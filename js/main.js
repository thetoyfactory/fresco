(function () {
    'use strict';

    var KEY_BACK = 10009;
    var lastKeyEl = document.getElementById('last-key');
    var isTizen = typeof window.tizen !== 'undefined';

    // Arrow keys / Enter / Back arrive by default. Extra keys (colors, numbers)
    // must be registered here, e.g. tizen.tvinputdevice.registerKey('ColorF0Red').

    document.addEventListener('keydown', function (e) {
        lastKeyEl.textContent = 'Key pressed: ' + (e.key || '?') + ' (' + e.keyCode + ')';

        if (e.keyCode === KEY_BACK) {
            if (isTizen) {
                tizen.application.getCurrentApplication().exit();
            }
        }
    });

    console.log('Fresco TV started. Running on Tizen:', isTizen);
})();
