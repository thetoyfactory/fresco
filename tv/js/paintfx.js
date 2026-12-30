// Painting progress as a small, random Mondrian that composes itself.
//
// Each run splits the canvas into a new arrangement of rectangles (seeded at
// random). As progress goes 0 -> 1, the black lines draw in, outer divisions
// first, then a few blocks fill with colour. Block colours come from the chosen
// style's thumbnail when it has vivid colours, otherwise Mondrian's own red,
// yellow and blue. Blocks wipe in. Plain 2D canvas: crisp and cheap.
window.FrescoPaint = (function () {
    'use strict';

    var PRIMARIES = ['#d6382c', '#f2c230', '#2a5aa8'];
    var PAPER = '#f3eee4', INK = '#161514';

    var canvas, ctx, raf = 0, plan = null, getProgress = null, shown = 0;

    function init(el) {
        canvas = el;
        ctx = canvas.getContext && canvas.getContext('2d');
        return !!ctx;
    }

    // Small seeded random generator, so one run's layout stays put while it animates.
    function rng(seed) {
        return function () {
            seed |= 0; seed = seed + 0x6D2B79F5 | 0;
            var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    // Split the unit square into rectangles. Each split adds one line segment;
    // outer splits come first, so the lines draw in from big to small.
    function compose(rand) {
        var lines = [], leaves = [];
        var snap = function (v) { return Math.round(v * 12) / 12; };   // a loose 12-step grid, very Mondrian
        (function split(x, y, w, h, depth) {
            var wide = w * 16 / 9 > h;  // the canvas is 16:9
            var canSplit = depth < 6 && (wide ? w : h) > 0.14;
            if (!canSplit || (depth > 2 && rand() < 0.18 * (depth - 1))) { leaves.push({ x: x, y: y, w: w, h: h }); return; }
            if (wide) {
                var sx = snap(x + w * (0.28 + rand() * 0.44));
                if (sx <= x || sx >= x + w) { leaves.push({ x: x, y: y, w: w, h: h }); return; }
                lines.push({ x1: sx, y1: y, x2: sx, y2: y + h, depth: depth });
                split(x, y, sx - x, h, depth + 1); split(sx, y, x + w - sx, h, depth + 1);
            } else {
                var sy = snap(y + h * (0.28 + rand() * 0.44));
                if (sy <= y || sy >= y + h) { leaves.push({ x: x, y: y, w: w, h: h }); return; }
                lines.push({ x1: x, y1: sy, x2: x + w, y2: sy, depth: depth });
                split(x, y, w, sy - y, depth + 1); split(x, sy, w, y + h - sy, depth + 1);
            }
        })(0, 0, 1, 1, 0);
        lines.sort(function (a, b) { return a.depth - b.depth; });
        return { lines: lines, leaves: leaves };
    }

    // Up to three vivid colours with clearly different hues from an image.
    function vividColours(img) {
        try {
            var c = document.createElement('canvas');
            c.width = c.height = 16;
            var g = c.getContext('2d');
            g.drawImage(img, 0, 0, 16, 16);
            var d = g.getImageData(0, 0, 16, 16).data, px = [];
            for (var i = 0; i < d.length; i += 4) {
                var r = d[i] / 255, gr = d[i + 1] / 255, b = d[i + 2] / 255;
                var max = Math.max(r, gr, b), min = Math.min(r, gr, b), s = max - min;
                if (s < 0.28 || max < 0.25) continue;
                var h = max === r ? ((gr - b) / s) % 6 : max === gr ? (b - r) / s + 2 : (r - gr) / s + 4;
                px.push({ rgb: [d[i], d[i + 1], d[i + 2]], s: s * max, hue: (h * 60 + 360) % 360 });
            }
            px.sort(function (a, b) { return b.s - a.s; });
            var picked = [];
            px.forEach(function (p) {
                var far = picked.every(function (q) { var dh = Math.abs(p.hue - q.hue); return Math.min(dh, 360 - dh) > 50; });
                if (far && picked.length < 3) picked.push(p);
            });
            return picked.map(function (p) { return 'rgb(' + p.rgb.join(',') + ')'; });
        } catch (e) {
            return [];   // an image we can't read
        }
    }

    function plan_(opts) {
        var rand = rng(Math.floor(Math.random() * 1e9));
        var layout = compose(rand);
        var colours = vividColours(opts.paletteImage);
        if (colours.length < 2) colours = PRIMARIES.slice();
        // Colour a few of the blocks (Mondrian leaves most of them white).
        var order = layout.leaves.map(function (l, i) { return i; }).sort(function () { return rand() - 0.5; });
        var fills = order.slice(0, Math.max(2, Math.min(5, Math.round(layout.leaves.length * 0.4)))).map(function (i, k) {
            var f = { rect: layout.leaves[i], colour: colours[k % colours.length], dir: rand() < 0.5 ? 'x' : 'y' };
            return f;
        });
        return { lines: layout.lines, fills: fills };
    }

    function draw(p) {
        var W = canvas.width, H = canvas.height, lw = Math.round(W * 0.011);
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, W, H);
        // Colour blocks fill in during the second half, one after another.
        plan.fills.forEach(function (f, i) {
            var start = 0.38 + (i / plan.fills.length) * 0.42, a = Math.max(0, Math.min(1, (p - start) / 0.2));
            if (!a) return;
            var r = f.rect;
            fillBlock(f, r.x * W, r.y * H, r.w * W, r.h * H, a);
        });
        // Lines draw in during the first half, outer divisions first.
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw;
        ctx.lineCap = 'butt';
        plan.lines.forEach(function (l, i) {
            var start = (i / plan.lines.length) * 0.4, a = Math.max(0, Math.min(1, (p - start) / 0.1));
            if (!a) return;
            var e = ease(a);
            ctx.beginPath();
            ctx.moveTo(l.x1 * W, l.y1 * H);
            ctx.lineTo((l.x1 + (l.x2 - l.x1) * e) * W, (l.y1 + (l.y2 - l.y1) * e) * H);
            ctx.stroke();
        });
    }

    function ease(t) { return 1 - Math.pow(1 - t, 3); }

    // Colour one block in (a = 0..1): a wipe across or up.
    function fillBlock(f, x, y, w, h, a) {
        var e = ease(a);
        ctx.fillStyle = f.colour;
        if (f.dir === 'x') ctx.fillRect(x, y, w * e, h); else ctx.fillRect(x, y + h * (1 - e), w, h * e);
    }

    function frame() {
        // Follow the real progress smoothly, so steps never jump.
        var target = Math.max(0, Math.min(1, getProgress ? getProgress() : 0));
        shown += (target - shown) * 0.08;
        draw(shown);
        raf = requestAnimationFrame(frame);
    }

    // opts: { paletteImage, progress: () => 0..1 }
    function start(opts) {
        if (!ctx) return false;
        stop();
        plan = plan_(opts);
        getProgress = opts.progress;
        shown = 0;
        frame();
        return true;
    }

    function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
    }

    return { init: init, start: start, stop: stop };
})();

// Edit progress: the painting itself, in the frame, with a very subtle shader:
// a faint slow ripple and a soft band of light gliding across now and then,
// like light catching a varnished canvas. Falls back to the still image.
window.FrescoShimmer = (function () {
    'use strict';

    var VERT = 'attribute vec2 p; varying vec2 vUv;' +
        'void main() { vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }';
    var FRAG = 'precision mediump float; varying vec2 vUv; uniform sampler2D uTex; uniform float uTime;' +
        'void main() {' +
        '  float t = uTime;' +
        // A ripple of about a pixel, slowly drifting
        '  vec2 d = 0.0016 * vec2(sin(vUv.y * 17.0 + t * 1.1), cos(vUv.x * 13.0 + t * 0.9));' +
        '  vec3 col = texture2D(uTex, vUv + d).rgb;' +
        // A soft diagonal sheen that crosses every few seconds
        '  float pos = mod(t * 0.22, 2.6) - 0.6;' +
        '  float band = exp(-pow((vUv.x + vUv.y * 0.55 - pos) * 5.0, 2.0));' +
        '  col += 0.07 * band * (0.6 + 0.4 * col);' +
        '  gl_FragColor = vec4(col, 1.0);' +
        '}';

    var canvas, gl, ctx2d, tex, uTime, raf = 0, startedAt = 0;

    function init(el) {
        canvas = el;
        try {
            gl = canvas.getContext('webgl', { antialias: false, alpha: false });
            if (!gl) throw new Error('no webgl');
            var prog = gl.createProgram();
            [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (s) {
                var sh = gl.createShader(s[0]);
                gl.shaderSource(sh, s[1]);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
                gl.attachShader(prog, sh);
            });
            gl.linkProgram(prog);
            gl.useProgram(prog);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            var loc = gl.getAttribLocation(prog, 'p');
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            uTime = gl.getUniformLocation(prog, 'uTime');
            tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        } catch (e) {
            gl = null;
            ctx2d = canvas.getContext('2d');   // still image instead
        }
        return !!(gl || ctx2d);
    }

    function frame() {
        gl.uniform1f(uTime, (performance.now() - startedAt) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        raf = requestAnimationFrame(frame);
    }

    // opts: { image }  (an <img> that has loaded)
    function start(opts) {
        stop();
        if (gl) {
            try {
                gl.viewport(0, 0, canvas.width, canvas.height);
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, opts.image);
                startedAt = performance.now();
                frame();
                return true;
            } catch (e) { return false; }   // e.g. an image the browser won't let us read
        }
        if (ctx2d) { ctx2d.drawImage(opts.image, 0, 0, canvas.width, canvas.height); return true; }
        return false;
    }

    function stop() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
    }

    return { init: init, start: start, stop: stop };
})();
