// Painting progress as a small, random Mondrian that composes itself.
//
// Each run splits the canvas into a new arrangement of rectangles (seeded at
// random). As progress goes 0 -> 1, the black lines draw in, outer divisions
// first, then a few blocks fill with colour. Block colours come from the chosen
// style's thumbnail when it has vivid colours, otherwise Mondrian's own red,
// yellow and blue. Plain 2D canvas: a few rectangles, crisp and cheap.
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
            return { rect: layout.leaves[i], colour: colours[k % colours.length], dir: rand() < 0.5 ? 'x' : 'y' };
        });
        return { lines: layout.lines, fills: fills };
    }

    function draw(p) {
        var W = canvas.width, H = canvas.height, lw = Math.round(W * 0.011);
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, W, H);
        // Colour blocks fill in during the second half, one after another.
        plan.fills.forEach(function (f, i) {
            var start = 0.42 + (i / plan.fills.length) * 0.5, a = Math.max(0, Math.min(1, (p - start) / 0.12));
            if (!a) return;
            var r = f.rect, x = r.x * W, y = r.y * H, w = r.w * W, h = r.h * H;
            ctx.fillStyle = f.colour;
            if (f.dir === 'x') ctx.fillRect(x, y, w * ease(a), h); else ctx.fillRect(x, y + h * (1 - ease(a)), w, h * ease(a));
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
        // Frame edge
        ctx.lineWidth = lw * 0.9;
        ctx.strokeRect(lw * 0.45, lw * 0.45, W - lw * 0.9, H - lw * 0.9);
    }

    function ease(t) { return 1 - Math.pow(1 - t, 3); }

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
