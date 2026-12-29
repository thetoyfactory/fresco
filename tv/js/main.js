(function () {
    'use strict';

    // ---- Constants ---------------------------------------------------------
    var KEY = {
        LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
        BACK: 10009, ESC: 27,
        IME_DONE: 65376, IME_CANCEL: 65385
    };
    var isTizen = typeof window.tizen !== 'undefined';
    var GRID_COLUMNS = 6;
    var REQUEST_TIMEOUT_MS = 120000;
    var EXPECTED_PAINT_MS = 7000;   // typical generation time, drives the progress bar

    // ---- Config ------------------------------------------------------------
    // TV build: js/config.js sets FRESCO_CONFIG. Web preview: same-origin API,
    // key from ?key=... (remembered in localStorage).
    var config = window.FRESCO_CONFIG || {};
    var apiBase = (config.apiUrl || '/api/generate').replace(/\/generate$/, '');
    var apiKey = config.apiKey || (function () {
        var fromUrl = new URLSearchParams(location.search).get('key');
        if (fromUrl) localStorage.setItem('frescoKey', fromUrl);
        return fromUrl || localStorage.getItem('frescoKey') || '';
    })();

    // ---- Elements ----------------------------------------------------------
    function $(id) { return document.getElementById(id); }
    var el = {
        step1: $('step-1'), subject: $('subject'), prompt: $('prompt'), hint1: $('hint-1'),
        type: $('type'), toStyles: $('to-styles'),
        subjectEcho: $('subject-echo'), grid: $('style-grid'),
        artwork: $('artwork'), painting: $('painting'), paintingText: $('painting-text'), progress: $('progress-bar'),
        failed: $('failed'), failedText: $('failed-text'), retry: $('retry'), failedBack: $('failed-back'),
        resultBar: $('result-bar'), caption: $('result-caption'), editInput: $('edit-input'),
        save: $('save'), edit: $('edit'), again: $('again'), toast: $('toast')
    };

    // ---- State -------------------------------------------------------------
    var styles = window.FRESCO_STYLES;
    var state = {
        step: 1,
        mode: 'idle',        // step 1: 'idle' | 'typing' | 'ready'
        phase: 'idle',       // step 3: 'painting' | 'editing' (typing a touch-up) | 'failed' | 'done'
        focus: 0,
        subject: '',
        styleIndex: 0,
        image: null,         // { blob, url } currently shown
        lastAction: null,    // function to repeat on "Try again"
        lastActionIsEdit: false,
        request: null,       // AbortController for the in-flight API call
        ticker: null         // progress bar animation interval
    };

    // ---- Style grid --------------------------------------------------------
    styles.forEach(function (s, i) {
        var card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = '<img src="' + s.thumb + '" alt=""><span>' + s.label + '</span>';
        card.addEventListener('click', function () { state.styleIndex = i; paint(); });
        el.grid.appendChild(card);
    });
    var cards = el.grid.children;

    // ---- Focus -------------------------------------------------------------
    // Buttons the remote can reach, in on-screen order (left to right), so the
    // arrow keys move the way the layout looks. Keep in sync with index.html.
    function focusables() {
        if (state.step === 1) {
            if (state.mode === 'idle') return [el.type];
            if (state.mode === 'ready') return [el.type, el.toStyles];
            return [];
        }
        if (state.step === 3) {
            if (state.phase === 'done') return [el.save, el.edit, el.again];
            if (state.phase === 'failed') return [el.retry, el.failedBack];
        }
        return [];
    }

    function focusOn(target) {
        var i = focusables().indexOf(target);
        state.focus = i < 0 ? 0 : i;
    }

    // ---- Rendering ---------------------------------------------------------
    function render() {
        document.querySelectorAll('.step').forEach(function (s) {
            s.classList.toggle('active', s.id === 'step-' + state.step);
        });
        document.querySelectorAll('.steps li').forEach(function (li) {
            var n = Number(li.dataset.step);
            li.classList.toggle('current', n === state.step);
            li.classList.toggle('done', n < state.step);
        });

        // Step 1
        el.step1.dataset.mode = state.mode;
        el.subject.textContent = state.subject;
        el.type.textContent = state.mode === 'ready' ? 'Change' : 'Type what to paint';
        el.type.classList.toggle('primary', state.mode !== 'ready');
        el.hint1.innerHTML = {
            idle: 'Press <b>OK</b> to open the keyboard.',
            typing: 'Type, then press <b>Done</b> on the keyboard.',
            ready: 'Choose <b>Next</b> to pick a style.'
        }[state.mode];

        // Step 3
        var p = state.phase;
        document.body.classList.toggle('fullscreen', state.step === 3 && (p === 'done' || p === 'editing'));
        el.artwork.classList.toggle('show', !!state.image && p !== 'failed' && !(p === 'painting' && !state.lastActionIsEdit));
        el.artwork.classList.toggle('dim', p === 'painting');
        el.painting.classList.toggle('show', p === 'painting');
        el.failed.classList.toggle('show', p === 'failed');
        el.resultBar.classList.toggle('show', p === 'done' || p === 'editing');
        el.resultBar.classList.toggle('editing', p === 'editing');

        // Focus ring
        document.querySelectorAll('.focused').forEach(function (e) { e.classList.remove('focused'); });
        if (state.step === 2) {
            cards[state.styleIndex].classList.add('focused');
        } else {
            var list = focusables();
            if (list[state.focus]) list[state.focus].classList.add('focused');
        }
    }

    function startTicker(fn) {
        stopTicker();
        var started = Date.now();
        state.ticker = setInterval(function () { fn(Date.now() - started); }, 100);
        fn(0);
    }

    function stopTicker() { clearInterval(state.ticker); state.ticker = null; }

    function toast(message) {
        el.toast.textContent = message;
        el.toast.classList.add('show');
        clearTimeout(toast.t);
        toast.t = setTimeout(function () { el.toast.classList.remove('show'); }, 3500);
    }

    function goTo(step) {
        state.step = step;
        state.focus = 0;
        if (step === 2) el.subjectEcho.textContent = '“' + state.subject + '”';
        render();
    }

    // ---- Typing (the TV keyboard opens when an input gets focus) -----------
    function startTyping() {
        state.mode = 'typing';
        el.prompt.value = state.subject;
        render();
        el.prompt.focus();
    }

    function finishTyping() {
        if (state.mode !== 'typing') return;
        state.mode = 'ready';
        el.prompt.blur();
        var text = el.prompt.value.trim();
        if (text) state.subject = text;
        state.mode = state.subject ? 'ready' : 'idle';
        focusOn(state.subject ? el.toStyles : el.type);
        render();
    }

    function startEditTyping() {
        state.phase = 'editing';
        el.editInput.value = '';
        render();
        el.editInput.focus();
    }

    // done: true submits the touch-up, false cancels it.
    function finishEditTyping(done) {
        if (state.phase !== 'editing') return;
        state.phase = 'done';
        el.editInput.blur();
        var text = el.editInput.value.trim();
        if (done && text) return editImage(text);
        focusOn(el.edit);
        render();
    }

    // ---- Painting ----------------------------------------------------------
    function callApi(path, body) {
        cancelRequest();
        var controller = new AbortController();
        state.request = controller;
        var timeout = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
        return fetch(apiBase + '/' + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-fresco-key': apiKey },
            body: JSON.stringify(body),
            signal: controller.signal
        }).then(function (res) {
            if (res.ok) return res.blob();
            return res.json().catch(function () { return {}; }).then(function (b) {
                throw new Error(b.error || ('Server error ' + res.status));
            });
        }).then(function (blob) {
            clearTimeout(timeout);
            if (state.request !== controller) throw new Error('superseded');
            state.request = null;
            return blob;
        }, function (err) {
            clearTimeout(timeout);
            if (state.request !== controller) throw new Error('superseded');
            state.request = null;
            throw err.name === 'AbortError' ? new Error('It took too long.') : err;
        });
    }

    function cancelRequest() {
        if (state.request) state.request.abort();
        state.request = null;
    }

    function runPainting(message, isEdit, makeRequest) {
        state.step = 3;
        state.phase = 'painting';
        state.lastActionIsEdit = isEdit;
        el.paintingText.textContent = message;
        startTicker(function (t) {
            // Ease towards 95%: honest about "almost done" without claiming to be done.
            el.progress.style.width = (95 * (1 - Math.exp(-t / (EXPECTED_PAINT_MS / 2)))) + '%';
        });
        render();

        makeRequest().then(function (blob) {
            stopTicker();
            el.progress.style.width = '100%';
            setImage(blob);
            state.phase = 'done';
            focusOn(el.save);
            render();
        }, function (err) {
            if (err.message === 'superseded') return;
            stopTicker();
            el.failedText.textContent = err.message;
            state.phase = 'failed';
            state.focus = 0;
            render();
        });
    }

    function paint() {
        var style = styles[state.styleIndex];
        el.caption.textContent = '“' + state.subject + '” · ' + style.label;
        state.lastAction = paint;
        runPainting('Painting “' + state.subject + '” as ' + style.label + '…', false, function () {
            return callApi('generate', { prompt: state.subject, style: style.id });
        });
    }

    function editImage(instruction) {
        var style = styles[state.styleIndex];
        var source = state.image.blob;
        state.lastAction = function () { editImage(instruction); };
        runPainting('Touching up: “' + instruction + '”', true, function () {
            return blobToBase64(source).then(function (b64) {
                return callApi('edit', { image: b64, instruction: instruction, style: style.id });
            });
        });
    }

    function blobToBase64(blob) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(String(reader.result).split(',')[1]); };
            reader.onerror = function () { reject(new Error('Could not read the image')); };
            reader.readAsDataURL(blob);
        });
    }

    function setImage(blob) {
        if (state.image) URL.revokeObjectURL(state.image.url);
        state.image = { blob: blob, url: URL.createObjectURL(blob) };
        el.artwork.src = state.image.url;
    }

    function save() {
        // TODO: Art Mode upload. The TV's art service only answers on its secure
        // port, which the TV's own web engine refuses, so this needs a helper.
        toast('Saving to Art Mode is coming next');
    }

    function startAgain() {
        cancelRequest();
        stopTicker();
        state.subject = '';
        state.image = null;
        state.phase = 'idle';
        state.mode = 'idle';
        el.prompt.value = '';
        goTo(1);
    }

    // ---- Navigation --------------------------------------------------------
    function back() {
        if (state.step === 1) {
            if (isTizen) tizen.application.getCurrentApplication().exit();
        } else if (state.step === 2) {
            goTo(1);
        } else if (state.phase === 'painting' || state.phase === 'failed') {
            cancelRequest();
            stopTicker();
            if (state.lastActionIsEdit && state.image) { state.phase = 'done'; focusOn(el.edit); render(); }
            else { state.phase = 'idle'; goTo(2); }
        } else {
            state.phase = 'idle';
            goTo(2);
        }
    }

    function activate(target) {
        if (target === el.type) startTyping();
        else if (target === el.toStyles) goTo(2);
        else if (target === el.save) save();
        else if (target === el.edit) startEditTyping();
        else if (target === el.again) startAgain();
        else if (target === el.retry) state.lastAction();
        else if (target === el.failedBack) back();
    }

    // ---- Keys --------------------------------------------------------------
    // While an input has focus the TV keyboard is up: let it handle keys, and
    // finish on Done/Enter or cancel on the keyboard's Cancel/Esc.
    function inputKeys(input, onDone, onCancel) {
        input.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.keyCode === KEY.ENTER || e.keyCode === KEY.IME_DONE) { e.preventDefault(); onDone(); }
            else if (e.keyCode === KEY.IME_CANCEL || e.keyCode === KEY.ESC) { e.preventDefault(); onCancel(); }
        });
        input.addEventListener('blur', onCancel);
    }
    inputKeys(el.prompt, finishTyping, finishTyping); // keep whatever was typed
    inputKeys(el.editInput, function () { finishEditTyping(true); }, function () { finishEditTyping(false); });

    document.addEventListener('keydown', function (e) {
        var code = e.keyCode;
        if (code === KEY.BACK || code === KEY.ESC) { e.preventDefault(); back(); return; }

        if (state.step === 2) {
            var i = state.styleIndex;
            if (code === KEY.LEFT && i % GRID_COLUMNS > 0) i--;
            else if (code === KEY.RIGHT && i % GRID_COLUMNS < GRID_COLUMNS - 1 && i < styles.length - 1) i++;
            else if (code === KEY.UP && i - GRID_COLUMNS >= 0) i -= GRID_COLUMNS;
            else if (code === KEY.DOWN) i = Math.min(i + GRID_COLUMNS, styles.length - 1);
            else if (code === KEY.ENTER) { e.preventDefault(); paint(); return; }
            else return;
            e.preventDefault();
            state.styleIndex = i;
            render();
            return;
        }

        var list = focusables();
        if (!list.length) return;
        if (code === KEY.LEFT) state.focus = Math.max(0, state.focus - 1);
        else if (code === KEY.RIGHT) state.focus = Math.min(list.length - 1, state.focus + 1);
        else if (code === KEY.ENTER) { e.preventDefault(); activate(list[state.focus]); return; }
        else return;
        e.preventDefault();
        render();
    });

    // Mouse/touch for the web preview.
    [el.type, el.toStyles, el.save, el.edit, el.again, el.retry, el.failedBack].forEach(function (b) {
        b.addEventListener('click', function () { focusOn(b); activate(b); });
    });

    render();
})();
