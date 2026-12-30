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
        type: $('type'), random: $('random'), toStyles: $('to-styles'), galleryBtn: $('gallery-btn'), reset: $('reset'),
        subjectEcho: $('subject-echo'), grid: $('style-grid'),
        artwork: $('artwork'), painting: $('painting'), paintingText: $('painting-text'), progress: $('progress-bar'),
        failed: $('failed'), failedText: $('failed-text'), retry: $('retry'), failedBack: $('failed-back'),
        resultBar: $('result-bar'), caption: $('result-caption'), editInput: $('edit-input'),
        edit: $('edit'), history: $('history'), again: $('again'), toast: $('toast'),
        galleryGrid: $('gallery-grid'), galleryHint: $('gallery-hint'),
        storyA: $('story-a'), storyB: $('story-b'), storyTitle: $('story-title'), storyCaption: $('story-caption'),
        strip: $('story-strip'), play: $('play'), storyEdit: $('story-edit'),
        playCaption: $('play-caption'), paintFx: $('paint-fx'), fxFrame: $('fx-frame'), storyGallery: $('story-gallery')
    };
    // Painting progress: a small Mondrian composing itself (falls back to the plain bar).
    var fxReady = !!(window.FrescoPaint && FrescoPaint.init(el.paintFx));
    var shimmerReady = !!(window.FrescoShimmer && FrescoShimmer.init($('edit-fx')));

    // ---- State -------------------------------------------------------------
    var styles = window.FRESCO_STYLES;
    var state = {
        step: 1,
        mode: 'idle',        // step 1: 'idle' | 'typing' | 'thinking' (random idea on its way) | 'ready'
        phase: 'idle',       // step 3: 'painting' | 'editing' (typing a touch-up) | 'failed' | 'done'
        focus: 0,
        subject: '',
        source: null,        // where the subject came from: 'typed' | 'random'
        styleIndex: 0,       // the chosen style
        cardIndex: 1,        // step 2's cursor: 0 is the Random card, then one card per style
        image: null,         // { blob, url } currently shown
        lastAction: null,    // function to repeat on "Try again"
        lastActionIsEdit: false,
        request: null,       // AbortController for the in-flight API call
        ticker: null,        // progress bar animation interval
        story: null,         // { artworkId, versionId } of the painting on screen, so edits link to it
        returnTo: null,      // 'story' when step 3 was opened from the story view
        gallery: { items: [], index: 0 },
        view: null           // story view: { artwork, index, row: 'strip' | 'buttons', from }
    };

    // ---- Style grid --------------------------------------------------------
    var randomCard = document.createElement('div');
    randomCard.className = 'card random-card';
    randomCard.innerHTML = '<div class="dice-thumb"><svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle class="dot" cx="8.5" cy="8.5" r="1.4"/><circle class="dot" cx="15.5" cy="8.5" r="1.4"/><circle class="dot" cx="12" cy="12" r="1.4"/><circle class="dot" cx="8.5" cy="15.5" r="1.4"/><circle class="dot" cx="15.5" cy="15.5" r="1.4"/></svg></div><span>Random</span>';
    randomCard.addEventListener('click', function () { state.cardIndex = 0; pickCard(); });
    el.grid.appendChild(randomCard);
    styles.forEach(function (s, i) {
        var card = document.createElement('div');
        card.className = 'card';
        card.innerHTML = '<img src="' + s.thumb + '" alt=""><span>' + s.label + '</span>';
        card.addEventListener('click', function () { state.cardIndex = i + 1; pickCard(); });
        el.grid.appendChild(card);
    });

    // OK on a card: the Random card picks a style by chance.
    function pickCard() {
        state.styleIndex = state.cardIndex === 0 ? Math.floor(Math.random() * styles.length) : state.cardIndex - 1;
        paint();
    }
    var cards = el.grid.children;

    // ---- Focus -------------------------------------------------------------
    // Buttons the remote can reach, in on-screen order (left to right), so the
    // arrow keys move the way the layout looks. Keep in sync with index.html.
    function focusables() {
        if (state.step === 1) {
            // On-screen order: Reset (bottom-left), the main buttons, Gallery (bottom-right).
            if (state.mode === 'idle') return [el.type, el.random, el.galleryBtn];
            // With an idea, two buttons: the way it was made (Edit or Random) and Next.
            if (state.mode === 'ready') return [el.reset, state.source === 'random' ? el.random : el.type, el.toStyles, el.galleryBtn];
            return [];
        }
        if (state.step === 3) {
            if (state.phase === 'done') return [el.edit, el.history, el.again];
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
        el.step1.classList.toggle('has-subject', !!state.subject);
        el.step1.dataset.source = state.source || '';
        el.subject.textContent = state.subject;
        // Before there's an idea: "Type something" (main) + Random.
        // With an idea: ✎ Edit + 🎲 Random + Next → (main).
        var ready = state.mode === 'ready' || (state.mode === 'thinking' && !!state.subject);
        el.type.querySelector('.type-text').textContent = ready ? 'Edit' : 'Type something';
        el.type.classList.toggle('with-icon', ready);
        el.type.classList.toggle('primary', !ready);
        el.hint1.innerHTML = { typing: 'Type, then press <b>Done</b> on the keyboard.', thinking: 'Thinking of something…' }[state.mode] || '';

        // Step 3
        var p = state.phase;
        document.body.classList.toggle('fullscreen', (state.step === 3 && (p === 'done' || p === 'editing')) || state.step === 'story');
        document.body.classList.toggle('browsing', state.step === 'gallery' || state.step === 'story');
        el.artwork.classList.toggle('show', !!state.image && p !== 'failed' && !(p === 'painting' && !state.lastActionIsEdit));
        el.artwork.classList.toggle('dim', p === 'painting');
        el.painting.classList.toggle('show', p === 'painting');
        el.failed.classList.toggle('show', p === 'failed');
        el.resultBar.classList.toggle('show', p === 'done' || p === 'editing');
        el.resultBar.classList.toggle('editing', p === 'editing');

        // Focus ring
        document.querySelectorAll('.focused').forEach(function (e) { e.classList.remove('focused'); });
        if (state.step === 2) {
            cards[state.cardIndex].classList.add('focused');
            // Keep the focused row on screen: scroll so it's the middle row when possible.
            var rowPx = cards[GRID_COLUMNS].offsetTop - cards[0].offsetTop;
            var row = Math.floor(state.cardIndex / GRID_COLUMNS), lastRow = Math.floor((cards.length - 1) / GRID_COLUMNS);
            var top = Math.max(0, Math.min(row - 1, lastRow - 2));
            el.grid.style.transform = 'translateY(' + (-top * rowPx) + 'px)';
            // Fade the edge where more styles are hidden, so it's clear the list goes on.
            el.grid.parentNode.classList.toggle('more-below', top + 2 < lastRow);
            el.grid.parentNode.classList.toggle('more-above', top > 0);
        } else if (state.step === 'gallery' || state.step === 'story') {
            renderBrowse();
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

    function stopTicker() {
        clearInterval(state.ticker);
        state.ticker = null;
        if (fxReady) FrescoPaint.stop();
        if (shimmerReady) FrescoShimmer.stop();
        document.body.classList.remove('fx', 'fx-edit');
    }

    function toast(message) {
        el.toast.textContent = message;
        el.toast.classList.add('show');
        clearTimeout(toast.t);
        toast.t = setTimeout(function () { el.toast.classList.remove('show'); }, 3500);
    }

    function goTo(step) {
        state.step = step;
        state.focus = 0;
        if (step === 1) focusOn(state.mode === 'ready' ? el.toStyles : el.type);
        if (step === 2) state.cardIndex = state.styleIndex + 1;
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
        if (text && text !== state.subject) { state.subject = text; state.source = 'typed'; }
        state.mode = state.subject ? 'ready' : 'idle';
        focusOn(state.subject ? el.toStyles : el.type);
        render();
    }

    // A short, child-safe idea from the server. Next is selected afterwards;
    // Random is one press to the left for another idea.
    function randomIdea() {
        if (state.mode === 'thinking') return;
        var before = state.mode;
        state.mode = 'thinking';
        render();
        getJson('/idea').then(function (body) {
            state.subject = body.prompt;
            state.source = 'random';
            el.prompt.value = body.prompt;
            state.mode = 'ready';
            focusOn(el.toStyles);   // Next is the default; Left reaches Random for another idea
            render();
        }, function (err) {
            state.mode = before;
            focusOn(el.random);
            render();
            toast(err.message);
        });
    }

    // Clear the idea: back to "Type something" and Random.
    function resetIdea() {
        state.subject = '';
        state.source = null;
        state.mode = 'idle';
        el.prompt.value = '';
        focusOn(el.type);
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
            if (res.ok) {
                return res.blob().then(function (blob) {
                    return { blob: blob, artworkId: res.headers.get('x-fresco-artwork'), versionId: res.headers.get('x-fresco-version') };
                });
            }
            return res.json().catch(function () { return {}; }).then(function (b) {
                throw new Error(b.error || ('Server error ' + res.status));
            });
        }).then(function (result) {
            clearTimeout(timeout);
            if (state.request !== controller) throw new Error('superseded');
            state.request = null;
            return result;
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
        state.progressValue = 0;
        startTicker(function (t) {
            // Ease towards 95%: honest about "almost done" without claiming to be done.
            state.progressValue = 0.95 * (1 - Math.exp(-t / (EXPECTED_PAINT_MS / 2)));
            el.progress.style.width = (100 * state.progressValue) + '%';
        });
        // In a real antique frame (gold or silver, at random): for a new painting,
        // a small Mondrian composing itself in the style's colours; for an edit,
        // the painting itself with a very subtle shimmer.
        el.fxFrame.dataset.frame = Math.random() < 0.5 ? 'gold' : 'silver';
        var current = isEdit && el.artwork.complete && el.artwork.naturalWidth ? el.artwork : null;
        var started = false;
        if (current && shimmerReady) {
            started = FrescoShimmer.start({ image: current });
            document.body.classList.toggle('fx-edit', started);
        }
        if (!started && fxReady) {
            started = FrescoPaint.start({
                paletteImage: cards[state.styleIndex + 1].querySelector('img'),
                progress: function () { return state.progressValue; }
            });
        }
        document.body.classList.toggle('fx', started);
        render();

        makeRequest().then(function (result) {
            stopTicker();
            el.progress.style.width = '100%';
            setImage(result.blob);
            // Remember where this painting lives, so the next edit links to it.
            state.story = result.artworkId ? { artworkId: result.artworkId, versionId: result.versionId } : null;
            state.phase = 'done';
            focusOn(el.edit);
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
        state.story = null;
        runPainting('Creating “' + state.subject + '” as ' + style.label + '…', false, function () {
            return callApi('generate', { prompt: state.subject, style: style.id });
        });
    }

    function editImage(instruction) {
        var style = styles[state.styleIndex];
        var image = state.image;
        var link = state.story ? { artworkId: state.story.artworkId, parent: state.story.versionId } : {};
        state.lastAction = function () { editImage(instruction); };
        el.caption.textContent = '“' + instruction + '” · ' + style.label;
        runPainting('Touching up: “' + instruction + '”', true, function () {
            // A saved version is edited by its URL; a fresh painting is sent along.
            var source = image.remote
                ? Promise.resolve({ imageUrl: image.url })
                : blobToBase64(image.blob).then(function (b64) { return { image: b64 }; });
            return source.then(function (src) {
                return callApi('edit', Object.assign(src, link, { instruction: instruction, style: style.id }));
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
        if (state.image && !state.image.remote) URL.revokeObjectURL(state.image.url);
        state.image = { blob: blob, url: URL.createObjectURL(blob) };
        el.artwork.src = state.image.url;
    }

    // Show a saved version in step 3, ready to edit.
    function setRemoteImage(url) {
        if (state.image && !state.image.remote) URL.revokeObjectURL(state.image.url);
        state.image = { blob: null, url: url, remote: true };
        el.artwork.src = url;
    }


    function startAgain() {
        cancelRequest();
        stopTicker();
        state.subject = '';
        state.source = null;
        state.image = null;
        state.story = null;
        state.returnTo = null;
        state.phase = 'idle';
        state.mode = 'idle';
        el.prompt.value = '';
        goTo(1);
    }

    // ---- Gallery and story -------------------------------------------------
    // Every painting and edit is saved by the server. The gallery lists the
    // artworks; the story view shows one artwork's versions as a film strip,
    // and Play walks through how it grew, prompt by prompt.
    var GALLERY_COLUMNS = 4;
    var GALLERY_ROW_PX = 320;      // card + gap, for scrolling the grid
    var STRIP_FRAME_PX = 196;      // thumbnail + gap, for scrolling the strip
    var PLAY_STEP_MS = 2200;       // per version
    var PLAY_REWIND_MS = 1100;     // the quick jump back to a fork point

    function getJson(path) {
        return fetch(apiBase + path, { headers: { 'x-fresco-key': apiKey } }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (body) {
                if (!res.ok) throw new Error(body.error || ('Server error ' + res.status));
                return body;
            });
        });
    }

    function styleLabel(id) {
        for (var i = 0; i < styles.length; i++) if (styles[i].id === id) return styles[i].label;
        return id;
    }

    function styleIndexOf(id) {
        for (var i = 0; i < styles.length; i++) if (styles[i].id === id) return i;
        return 0;
    }

    function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

    function openGallery() {
        state.step = 'gallery';
        el.galleryHint.textContent = 'Loading…';
        render();
        getJson('/artworks').then(function (items) {
            state.gallery.items = items;
            state.gallery.index = Math.min(state.gallery.index, Math.max(0, items.length - 1));
            // Keep the artwork you were just looking at selected, even if it moved.
            var viewed = state.view && state.view.artwork && state.view.artwork.id;
            items.forEach(function (a, i) { if (a.id === viewed) state.gallery.index = i; });
            buildGallery();
            render();
        }, function (err) {
            el.galleryHint.textContent = 'Couldn’t load the gallery: ' + err.message;
        });
    }

    function buildGallery() {
        el.galleryGrid.innerHTML = '';
        state.gallery.items.forEach(function (a, i) {
            var card = document.createElement('div');
            card.className = 'art-card';
            card.innerHTML = '<img alt=""><span class="badge"></span><span class="title"></span>';
            card.querySelector('img').dataset.src = a.cover;
            card.querySelector('.badge').textContent = plural(a.versions, 'version');
            card.querySelector('.title').textContent = a.title;
            card.addEventListener('click', function () { state.gallery.index = i; openStory(a.id, { from: 'gallery' }); });
            el.galleryGrid.appendChild(card);
        });
    }

    function renderBrowse() {
        if (state.step === 'gallery') {
            var g = state.gallery, row = Math.floor(g.index / GALLERY_COLUMNS);
            var cardsEls = el.galleryGrid.children;
            for (var i = 0; i < cardsEls.length; i++) {
                var r = Math.floor(i / GALLERY_COLUMNS), img = cardsEls[i].querySelector('img');
                cardsEls[i].classList.toggle('focused', i === g.index);
                // Load thumbnails for the rows on screen and just below.
                if (!img.src && r >= row - 1 && r <= row + 2) img.src = img.dataset.src;
            }
            var topRow = Math.max(0, row - 1), lastGalleryRow = Math.floor((cardsEls.length - 1) / GALLERY_COLUMNS);
            el.galleryGrid.style.transform = 'translateY(' + (-topRow * GALLERY_ROW_PX) + 'px)';
            el.galleryGrid.parentNode.classList.toggle('more-below', topRow + 1 < lastGalleryRow);
            if (g.items.length) {
                el.galleryHint.textContent = plural(g.items.length, 'artwork');
            } else if (el.galleryHint.textContent !== 'Loading…') {
                el.galleryHint.innerHTML = 'Nothing here yet. Paint something and it will show up here.';
            }
            return;
        }

        var v = state.view;
        if (!v || !v.artwork) return;
        var frames = el.strip.children;
        for (var j = 0; j < frames.length; j++) {
            frames[j].classList.toggle('current', j === v.index);
            frames[j].classList.toggle('focused', v.row === 'strip' && j === v.index);
        }
        el.strip.style.transform = 'translateX(' + (-Math.max(0, v.index - 4) * STRIP_FRAME_PX) + 'px)';
        var buttons = [el.play, el.storyEdit, el.storyGallery];
        buttons.forEach(function (b, k) { b.classList.toggle('focused', v.row === 'buttons' && k === v.button); });
    }

    function galleryKey(code) {
        var g = state.gallery, n = g.items.length, i = g.index;
        if (!n) return false;
        // Left/Right run through the whole list, wrapping onto the next/previous row.
        if (code === KEY.LEFT) i = Math.max(0, i - 1);
        else if (code === KEY.RIGHT) i = Math.min(n - 1, i + 1);
        else if (code === KEY.UP && i - GALLERY_COLUMNS >= 0) i -= GALLERY_COLUMNS;
        else if (code === KEY.DOWN && i + GALLERY_COLUMNS < n) i += GALLERY_COLUMNS;
        else if (code === KEY.DOWN && Math.floor(i / GALLERY_COLUMNS) < Math.floor((n - 1) / GALLERY_COLUMNS)) i = n - 1;
        else if (code === KEY.ENTER) { openStory(g.items[i].id, { from: 'gallery' }); return true; }
        else return false;
        g.index = i;
        render();
        return true;
    }

    // opts.select: version id to show (waits for it if it's still saving);
    // without it the story opens at version #1.
    // opts.from: 'gallery' or 'frame', where Back returns to.
    function openStory(artworkId, opts) {
        opts = opts || {};
        if (!artworkId) { toast('This painting wasn’t saved'); return; }
        stopPlay();
        state.step = 'story';
        state.view = { artwork: null, index: 0, row: 'strip', button: 0, from: opts.from || 'gallery', layer: null };
        el.storyTitle.textContent = '';
        el.storyCaption.textContent = 'Loading…';
        el.strip.innerHTML = '';
        render();

        var view = state.view, attempts = 0;
        (function load() {
            getJson('/artworks?id=' + encodeURIComponent(artworkId)).then(function (artwork) {
                var found = !opts.select || artwork.versions.some(function (x) { return x.id === opts.select; });
                if (!found && attempts++ < 5) { setTimeout(load, 1200); return; } // still saving
                if (state.view !== view) return;
                view.artwork = artwork;
                // Start at the first painting, unless a specific version was asked for.
                view.index = 0;
                artwork.versions.forEach(function (x, i) { if (x.id === opts.select) view.index = i; });
                buildStrip();
                showVersion(view.index);
            }, function (err) {
                if (attempts++ < 5) { setTimeout(load, 1200); return; } // a brand-new painting may still be saving
                if (state.view === view) el.storyCaption.textContent = 'Couldn’t load this artwork: ' + err.message;
            });
        })();
    }

    function buildStrip() {
        var a = state.view.artwork;
        el.strip.innerHTML = '';
        a.versions.forEach(function (x, i) {
            var frame = document.createElement('div');
            frame.className = 'frame';
            frame.innerHTML = '<img alt=""><span></span>';
            frame.querySelector('img').src = x.thumb;
            frame.querySelector('span').textContent = '#' + x.n;
            frame.addEventListener('click', function () { state.view.row = 'strip'; showVersion(i); });
            el.strip.appendChild(frame);
        });
    }

    function versionById(id) {
        var vs = state.view.artwork.versions;
        for (var i = 0; i < vs.length; i++) if (vs[i].id === id) return vs[i];
        return null;
    }

    // Crossfade to a version: load it into the hidden layer, then swap.
    function showVersion(i) {
        var v = state.view, a = v.artwork, x = a.versions[i];
        v.index = i;
        var next = v.layer === 'a' ? el.storyB : el.storyA;
        var prev = next === el.storyA ? el.storyB : el.storyA;
        v.layer = next === el.storyA ? 'a' : 'b';
        next.onload = function () { next.classList.add('show'); prev.classList.remove('show'); };
        if (next.src === x.image && next.complete) next.onload(); else next.src = x.image;

        el.storyTitle.textContent = '“' + a.title + '” · ' + styleLabel(a.style) + ' · ' + plural(a.versions.length, 'version');
        var parent = x.parent && versionById(x.parent);
        el.storyCaption.innerHTML = '';
        el.storyCaption.appendChild(document.createTextNode('#' + x.n + ' · “' + x.text + '”'));
        if (parent && parent.n !== x.n - 1) {
            var from = document.createElement('span');
            from.className = 'from';
            from.textContent = 'from #' + parent.n;
            el.storyCaption.appendChild(from);
        }
        render();
    }

    function storyKey(code) {
        var v = state.view;
        if (state.playing) { stopPlay(); return true; }   // any key stops the show
        if (!v || !v.artwork) return false;
        var last = v.artwork.versions.length - 1;
        if (v.row === 'strip') {
            if (code === KEY.LEFT && v.index > 0) showVersion(v.index - 1);
            else if (code === KEY.RIGHT && v.index < last) showVersion(v.index + 1);
            else if (code === KEY.RIGHT) { v.row = 'buttons'; v.button = 0; render(); }   // past the last version
            else if (code === KEY.DOWN) { v.row = 'buttons'; render(); }
            else if (code === KEY.ENTER) startPlay();
            else return code === KEY.LEFT || code === KEY.RIGHT;
            return true;
        }
        if (code === KEY.LEFT && v.button === 0) v.row = 'strip';   // back onto the strip
        else if (code === KEY.LEFT) v.button--;
        else if (code === KEY.RIGHT && v.button < 2) v.button++;
        else if (code === KEY.UP) v.row = 'strip';
        else if (code === KEY.ENTER) { storyActions[v.button](); return true; }
        else return code === KEY.LEFT || code === KEY.RIGHT;
        render();
        return true;
    }

    // The order Play walks the story: every version, depth first, children in
    // the order they were made. When the next version grew from an earlier one
    // (a fork), Play first rewinds to that version, so the branch makes sense.
    function playSequence() {
        var vs = state.view.artwork.versions, steps = [], shown = null;
        function children(id) { return vs.filter(function (x) { return x.parent === id; }); }
        function walk(x) {
            if (shown && x.parent && x.parent !== shown.id) {
                shown = versionById(x.parent);
                steps.push({ rewind: true, version: shown });
            }
            steps.push({ rewind: false, version: x });
            shown = x;
            children(x.id).forEach(walk);
        }
        vs.filter(function (x) { return !x.parent || !versionById(x.parent); }).forEach(walk);
        return steps;
    }

    function startPlay() {
        var v = state.view;
        if (!v || !v.artwork) return;
        var steps = playSequence(), back = v.index, k = 0;
        state.playing = true;
        document.body.classList.add('playing');
        (function step() {
            if (!state.playing) return;
            if (k >= steps.length) { stopPlay(); showVersion(back); return; }
            var s = steps[k++], x = s.version;
            showVersion(v.artwork.versions.indexOf(x));
            el.playCaption.classList.toggle('rewind', s.rewind);
            el.playCaption.innerHTML = '<span class="step-label"></span>';
            el.playCaption.firstChild.textContent = s.rewind ? '↺ back to #' + x.n : '#' + x.n + ' of ' + v.artwork.versions.length;
            if (!s.rewind) el.playCaption.appendChild(document.createTextNode(x.text));
            el.playCaption.classList.add('show');
            state.playTimer = setTimeout(step, s.rewind ? PLAY_REWIND_MS : PLAY_STEP_MS);
        })();
    }

    function stopPlay() {
        if (!state.playing) return;
        state.playing = false;
        clearTimeout(state.playTimer);
        document.body.classList.remove('playing');
        el.playCaption.classList.remove('show');
    }

    function leaveStory() {
        stopPlay();
        if (state.view && state.view.from === 'frame') {
            state.step = 3;
            focusOn(el.history);
            render();
        } else {
            openGallery();
        }
    }

    // Edit any version: it opens in the frame with the keyboard ready, and the
    // result is linked to that version (branching the story if it's an older one).
    function editFromStory() {
        var a = state.view.artwork, x = a.versions[state.view.index];
        state.subject = a.title;
        state.styleIndex = styleIndexOf(x.style);
        setRemoteImage(x.image);
        state.story = { artworkId: a.id, versionId: x.id };
        state.returnTo = 'story';
        state.lastActionIsEdit = true;
        el.caption.textContent = '#' + x.n + ' · “' + x.text + '” · ' + styleLabel(x.style);
        state.step = 3;
        state.phase = 'done';
        focusOn(el.edit);
        startEditTyping();
    }

    // Story buttons, left to right: Play, Edit this one, Gallery.
    var storyActions = [startPlay, editFromStory, function () { stopPlay(); openGallery(); }];
    [el.play, el.storyEdit, el.storyGallery].forEach(function (b, k) {
        b.addEventListener('click', function () { state.view.row = 'buttons'; state.view.button = k; storyActions[k](); });
    });

    // ---- Navigation --------------------------------------------------------
    function back() {
        if (state.step === 'gallery') { goTo(1); focusOn(el.galleryBtn); render(); return; }
        if (state.step === 'story') { if (state.playing) stopPlay(); else leaveStory(); return; }
        if (state.step === 3 && state.phase === 'done' && state.returnTo === 'story') {
            openStory(state.story.artworkId, { select: state.story.versionId, from: state.view && state.view.from });
            return;
        }
        if (state.step === 1) {
            // Quitting by accident feels like a crash, so ask for a second press.
            if (Date.now() - (state.exitAsked || 0) < 3000) {
                if (isTizen) tizen.application.getCurrentApplication().exit();
            } else {
                state.exitAsked = Date.now();
                toast('Press Back again to exit');
            }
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
        else if (target === el.random) randomIdea();
        else if (target === el.reset) resetIdea();
        else if (target === el.galleryBtn) openGallery();
        else if (target === el.history) openStory(state.story && state.story.artworkId, { select: state.story && state.story.versionId, from: 'frame' });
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
            var i = state.cardIndex, n = cards.length;
            // Left/Right run through the whole list, wrapping onto the next/previous row.
            if (code === KEY.LEFT) i = Math.max(0, i - 1);
            else if (code === KEY.RIGHT) i = Math.min(n - 1, i + 1);
            else if (code === KEY.UP && i - GRID_COLUMNS >= 0) i -= GRID_COLUMNS;
            else if (code === KEY.DOWN) i = Math.min(i + GRID_COLUMNS, n - 1);
            else if (code === KEY.ENTER) { e.preventDefault(); pickCard(); return; }
            else return;
            e.preventDefault();
            state.cardIndex = i;
            render();
            return;
        }

        if (state.step === 'gallery') { if (galleryKey(code)) e.preventDefault(); return; }
        if (state.step === 'story') { if (storyKey(code)) e.preventDefault(); return; }

        var list = focusables();
        if (!list.length) return;
        var corner = list[state.focus] === el.galleryBtn || list[state.focus] === el.reset;
        if (state.step === 1 && code === KEY.DOWN && !corner) focusOn(el.galleryBtn);   // down to the Gallery corner
        else if (state.step === 1 && code === KEY.UP && corner) focusOn(state.mode === 'ready' ? el.toStyles : el.type);
        else if (code === KEY.LEFT) state.focus = Math.max(0, state.focus - 1);
        else if (code === KEY.RIGHT) state.focus = Math.min(list.length - 1, state.focus + 1);
        else if (code === KEY.ENTER) { e.preventDefault(); activate(list[state.focus]); return; }
        else return;
        e.preventDefault();
        render();
    });

    // Mouse/touch for the web preview.
    [el.type, el.random, el.toStyles, el.galleryBtn, el.reset, el.edit, el.history, el.again, el.retry, el.failedBack].forEach(function (b) {
        b.addEventListener('click', function () { focusOn(b); activate(b); });
    });

    focusOn(el.type);
    render();
})();
