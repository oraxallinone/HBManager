$(document).ready(function () {
    $(document).ajaxStart(function () {
        $("#loadingSpinner").fadeIn(200);
    });
    $(document).ajaxStop(function () {
        $("#loadingSpinner").fadeOut(200);
    });

    $('#btnLogout').on('click', function (e) {
        e.preventDefault();
        window.location.href = this.dataset.logoutUrl;
    });

    var key = 'hbKeepMaximized';
    var $chk = $('#chkKeepMaximized');
    if (!$chk.length) return;

    $chk.prop('checked', localStorage.getItem(key) === 'true');

    // Inside iframe: only sync checkbox + tell parent to exit when unchecked
    if (window !== window.top) {
        $chk.on('change', function () {
            var on = $chk.is(':checked');
            localStorage.setItem(key, on ? 'true' : 'false');
            if (!on) {
                window.parent.postMessage({ type: 'hb-max-off', url: location.href }, location.origin);
            }
        });
        return;
    }

    $chk.on('change', function () {
        var on = $chk.is(':checked');
        localStorage.setItem(key, on ? 'true' : 'false');

        if (on) {
            document.documentElement.requestFullscreen();
        } else {
            exitMaximizeShell(location.href);
        }
    });

    window.addEventListener('message', function (e) {
        if (e.origin !== location.origin || !e.data || e.data.type !== 'hb-max-off') return;
        localStorage.setItem(key, 'false');
        exitMaximizeShell(e.data.url || location.href);
    });

    // Maximize ON + link click → open next page in shell (fullscreen does not drop)
    $(document).on('click', 'a[href]', function (e) {
        if (localStorage.getItem(key) !== 'true') return;
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.which === 2) return;
        if ($('#hbMaxShell').length && $(e.target).closest('#hbMaxShell').length) return;

        var raw = this.getAttribute('href');
        if (!raw || raw.charAt(0) === '#' || raw.indexOf('javascript:') === 0) return;

        var url;
        try { url = new URL(this.href, location.href); } catch (err) { return; }
        if (url.origin !== location.origin || url.href === location.href) return;

        e.preventDefault();
        openMaximizeShell(url.href);
    });
});

function openMaximizeShell(url) {
    var $frame = $('#hbMaxFrame');
    if (!$frame.length) {
        $('html').addClass('hb-max-shell');
        $frame = $('<iframe id="hbMaxFrame" title="HB Manager"></iframe>');
        $('<div id="hbMaxShell"></div>').append($frame).appendTo('body');
    }

    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
    }

    $frame.attr('src', url);
    history.replaceState(null, '', url);
}

function exitMaximizeShell(url) {
    if (document.fullscreenElement) {
        document.exitFullscreen();
    }
    if ($('#hbMaxShell').length) {
        location.replace(url || location.href);
    }
}
