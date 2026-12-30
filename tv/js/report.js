// Sends uncaught errors to /api/log so TV crashes show up in the Vercel logs.
// At most 10 per session, so a looping error can't flood them.
(function () {
    'use strict';
    var config = window.FRESCO_CONFIG || {};
    var url = (config.apiUrl || '/api/generate').replace(/\/generate$/, '') + '/log';
    var sent = 0;

    function report(message, source, line, stack) {
        if (sent++ >= 10) return;
        var active = document.querySelector('.step.active');
        try {
            fetch(url, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-fresco-key': config.apiKey || localStorage.getItem('frescoKey') || '' },
                body: JSON.stringify({ message: String(message), source: source, line: line, stack: stack, screen: active && active.id })
            }).catch(function () {});
        } catch (e) { /* reporting must never cause its own error */ }
    }

    window.addEventListener('error', function (e) {
        report(e.message, e.filename, e.lineno, e.error && e.error.stack);
    });
    window.addEventListener('unhandledrejection', function (e) {
        var r = e.reason || {};
        report('Unhandled promise: ' + (r.message || r), '', 0, r.stack);
    });
})();
