(function () {
    'use strict';

    // ---- Remote keys -------------------------------------------------------
    var KEY = {
        LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
        BACK: 10009, ESC: 27,
        IME_DONE: 65376, IME_CANCEL: 65385
    };
    var isTizen = typeof window.tizen !== 'undefined';
    var GRID_COLUMNS = 5;
    var TIMEOUT_MS = 120000;

    // ---- Config ------------------------------------------------------------
    // TV build: js/config.js sets FRESCO_CONFIG. Web preview: same-origin API,
    // key from ?key=... (remembered in localStorage).
    var config = window.FRESCO_CONFIG || {};
    var apiUrl = config.apiUrl || '/api/generate';
    var apiKey = config.apiKey || (function () {
        var fromUrl = new URLSearchParams(location.search).get('key');
        if (fromUrl) localStorage.setItem('frescoKey', fromUrl);
        return fromUrl || localStorage.getItem('frescoKey') || '';
    })();

    // ---- Elements ----------------------------------------------------------
    function $(id) { return document.getElementById(id); }
    var el = {
        prompt: $('prompt'), toStyles: $('to-styles'),
        subjectEcho: $('subject-echo'), grid: $('style-grid'),
        painting: $('painting'), paintingText: $('painting-text'), timer: $('painting-timer'),
        failed: $('failed'), failedText: $('failed-text'), retry: $('retry'), failedBack: $('failed-back'),
        artwork: $('artwork'), resultBar: $('result-bar'), caption: $('result-caption'),
        save: $('save'), again: $('again'), toast: $('toast')
    };

    // ---- State -------------------------------------------------------------
    var state = {
        step: 1,
        focus: 0,          // index into the current step's focusable list
        styleIndex: 0,
        phase: 'idle',     // step 3: 'painting' | 'failed' | 'done'
        request: null,     // AbortController for the in-flight generation
        timer: null,
        image: null        // { blob, url } of the last artwork
    };

    // Build the style grid.
    var styles = window.FRESCO_STYLES;
    styles.forEach(function (s, i) {
        var card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = '<img src="' + s.thumb + '" alt=""><span>' + s.label + '</span>';
        card.addEventListener('click', function () { state.styleIndex = i; render(); paint(); });
        el.grid.appendChild(card);
    });
    var cards = el.grid.children;

    // Focusable elements per step/phase (step 2 uses the grid instead).
    function focusables() {
        if (state.step === 1) return [el.prompt, el.toStyles];
        if (state.step === 3 && state.phase === 'done') return [el.save, el.again];
        if (state.step === 3 && state.phase === 'failed') return [el.retry, el.failedBack];
        return [];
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
        document.body.classList.toggle('fullscreen', state.step === 3 && state.phase === 'done');

        document.querySelectorAll('.focused').forEach(function (e) { e.classList.remove('focused'); });
        if (state.step === 2) {
            cards[state.styleIndex].classList.add('focused');
        } else {
            var list = focusables();
            if (list[state.focus]) list[state.focus].classList.add('focused');
        }

        el.painting.classList.toggle('show', state.phase === 'painting');
        el.failed.classList.toggle('show', state.phase === 'failed');
        el.artwork.classList.toggle('show', state.phase === 'done');
        el.resultBar.classList.toggle('show', state.phase === 'done');
    }

    function goTo(step) {
        state.step = step;
        state.focus = 0;
        if (step === 1) state.focus = el.prompt.value.trim() ? 1 : 0;
        if (step === 2) el.subjectEcho.textContent = '“' + subject() + '”';
        render();
    }

    function toast(message) {
        el.toast.textContent = message;
        el.toast.classList.add('show');
        clearTimeout(toast.t);
        toast.t = setTimeout(function () { el.toast.classList.remove('show'); }, 3500);
    }

    function subject() { return el.prompt.value.trim(); }

    // ---- Actions -----------------------------------------------------------
    function nextFromPrompt() {
        el.prompt.blur();
        if (!subject()) {
            toast('Type what you want to paint first');
            state.focus = 0;
            render();
            return;
        }
        goTo(2);
    }

    function paint() {
        var style = styles[state.styleIndex];
        cancelPainting();
        state.step = 3;
        state.phase = 'painting';
        state.focus = 0;
        el.paintingText.textContent = 'Painting “' + subject() + '” as ' + style.label + '…';

        var started = Date.now();
        el.timer.textContent = '0s';
        state.timer = setInterval(function () {
            el.timer.textContent = Math.round((Date.now() - started) / 1000) + 's';
        }, 1000);
        render();

        var controller = new AbortController();
        state.request = controller;
        var timeout = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);

        fetch(apiUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-fresco-key': apiKey },
            body: JSON.stringify({ prompt: subject(), style: style.id }),
            signal: controller.signal
        }).then(function (res) {
            if (res.ok) return res.blob();
            return res.json().catch(function () { return {}; }).then(function (body) {
                throw new Error(body.error || ('Server error ' + res.status));
            });
        }).then(function (blob) {
            if (state.request !== controller) return; // cancelled meanwhile
            setImage(blob);
            el.caption.textContent = '“' + subject() + '” · ' + style.label;
            finishPainting('done');
        }).catch(function (err) {
            if (state.request !== controller) return;
            el.failedText.textContent = err.name === 'AbortError' ? 'It took too long. Try again?' : err.message;
            finishPainting('failed');
        }).then(function () { clearTimeout(timeout); });
    }

    function finishPainting(phase) {
        clearInterval(state.timer);
        state.request = null;
        state.phase = phase;
        state.focus = 0;
        render();
    }

    function cancelPainting() {
        clearInterval(state.timer);
        if (state.request) state.request.abort();
        state.request = null;
        state.phase = 'idle';
    }

    function setImage(blob) {
        if (state.image) URL.revokeObjectURL(state.image.url);
        state.image = { blob: blob, url: URL.createObjectURL(blob) };
        el.artwork.src = state.image.url;
    }

    function save() {
        // TODO: push state.image.blob to Art Mode. Needs a helper on the local
        // network, because the TV's art upload uses a raw socket browsers can't open.
        toast('Saving to Art Mode is coming next');
    }

    function startAgain() {
        cancelPainting();
        el.prompt.value = '';
        goTo(1);
    }

    function back() {
        if (state.step === 1) {
            if (isTizen) tizen.application.getCurrentApplication().exit();
        } else if (state.step === 2) {
            goTo(1);
        } else {
            cancelPainting();
            goTo(2);
        }
    }

    function activate(target) {
        if (target === el.prompt) { el.prompt.focus(); return; } // opens the TV keyboard
        if (target === el.toStyles) nextFromPrompt();
        else if (target === el.save) save();
        else if (target === el.again) startAgain();
        else if (target === el.retry) paint();
        else if (target === el.failedBack) back();
    }

    // ---- Input -------------------------------------------------------------
    // While typing in the prompt box, let the box handle keys except "done".
    el.prompt.addEventListener('keydown', function (e) {
        if (e.keyCode === KEY.ENTER || e.keyCode === KEY.IME_DONE) {
            e.preventDefault();
            e.stopPropagation();
            nextFromPrompt();
        } else if (e.keyCode === KEY.IME_CANCEL || e.keyCode === KEY.ESC ||
                   e.keyCode === KEY.UP || e.keyCode === KEY.DOWN) {
            e.stopPropagation();
            el.prompt.blur();
            state.focus = e.keyCode === KEY.DOWN ? 1 : 0;
            render();
        } else {
            e.stopPropagation(); // typing, cursor movement
        }
    });

    document.addEventListener('keydown', function (e) {
        var code = e.keyCode;
        if (code === KEY.BACK || code === KEY.ESC) { e.preventDefault(); back(); return; }

        if (state.step === 2) {
            var i = state.styleIndex;
            if (code === KEY.LEFT && i % GRID_COLUMNS > 0) i--;
            else if (code === KEY.RIGHT && i % GRID_COLUMNS < GRID_COLUMNS - 1 && i < styles.length - 1) i++;
            else if (code === KEY.UP && i - GRID_COLUMNS >= 0) i -= GRID_COLUMNS;
            else if (code === KEY.DOWN) i = Math.min(i + GRID_COLUMNS, styles.length - 1);
            else if (code === KEY.ENTER) { paint(); return; }
            else return;
            e.preventDefault();
            state.styleIndex = i;
            render();
            return;
        }

        var list = focusables();
        if (!list.length) return;
        var horizontal = state.step === 3;
        var prev = horizontal ? KEY.LEFT : KEY.UP;
        var next = horizontal ? KEY.RIGHT : KEY.DOWN;
        if (code === prev) state.focus = Math.max(0, state.focus - 1);
        else if (code === next) state.focus = Math.min(list.length - 1, state.focus + 1);
        else if (code === KEY.ENTER) { e.preventDefault(); activate(list[state.focus]); return; }
        else return;
        e.preventDefault();
        render();
    });

    // Mouse/touch for the web preview.
    [el.toStyles, el.save, el.again, el.retry, el.failedBack].forEach(function (b) {
        b.addEventListener('click', function () { activate(b); });
    });
    el.prompt.addEventListener('focus', function () { state.focus = 0; render(); });

    render();
})();
