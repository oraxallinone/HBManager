$('.app-content-header').hide();

$(function () {
    var monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var repeatSwalGlass = {
        popup: 'repeat-swal-glass',
        container: 'repeat-swal-glass-container'
    };

    function loadRepeatStatus() {
        $.getJSON('/RepeatStatus/GetRepeatStatus').done(function (result) {
            var columns = result.columns || [], header = '<tr><th>G1</th><th>G2</th><th>G3</th><th>G4</th>';
            $.each(columns, function (_, column) { header += '<th>' + formatMonthHeader(column) + '</th>'; });
            $('#repeatStatusHead').html(header + '</tr>');
            var body = '';
            $.each(result.rows || [], function (_, row) {
                body += '<tr><td class="group-cell">' + display(row.G1Name) + '</td><td class="group-cell">' + display(row.G2Name) + '</td><td class="group-cell">' + display(row.G3Name) + '</td><td class="group-cell">' + display(row.G4Name) + '</td>';
                $.each(columns, function (_, column) {
                    var parts = column.split('-');
                    var completed = row.completed && row.completed.indexOf(column) >= 0;
                    body += '<td class="repeat-status-amount-cell' + (completed ? ' repeat-status-completed' : '') + '" data-year="' + parts[0] + '" data-month="' + parseInt(parts[1], 10) + '" data-g1="' + display(row.G1Id) + '" data-g2="' + display(row.G2Id) + '" data-g3="' + display(row.G3Id) + '" data-g4="' + display(row.G4Id) + '">' + number(row.amounts[column]) + '</td>';
                });
                body += '</tr>';
            });
            $('#repeatStatusBody').html(body || '<tr><td class="repeat-status-empty" colspan="' + (columns.length + 4) + '">No repeat budget found.</td></tr>');
        }).fail(function () { $('#repeatStatusBody').html('<tr><td class="repeat-status-empty" colspan="20">Unable to load repeat status.</td></tr>'); });
    }
    function display(value) { return value === null || value === undefined ? '' : value; }
    function number(value) { return value === null || value === undefined || value === 0 ? '' : Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
    function formatMonthHeader(column) {
        var parts = column.split('-'), year = parts[0], month = parseInt(parts[1], 10);
        return year.substring(2) + '/ ' + ('0' + month).slice(-2) + '/ ' + monthNames[month - 1];
    }
    function showRepeatToast(icon, title) {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: icon,
            title: title,
            showConfirmButton: false,
            timer: 2000,
            timerProgressBar: true,
            customClass: { popup: 'repeat-swal-toast-glass' }
        });
    }
    function saveRepeatStatus(cell, completed) {
        var request = {
            year: parseInt(cell.data('year'), 10),
            month: parseInt(cell.data('month'), 10),
            g1: nullableInt(cell.data('g1')),
            g2: nullableInt(cell.data('g2')),
            g3: nullableInt(cell.data('g3')),
            g4: nullableInt(cell.data('g4')),
            completed: !completed
        };
        $.post('/RepeatStatus/SetRepeatStatus', request).done(function () {
            cell.toggleClass('repeat-status-completed', !completed);
            showRepeatToast('success', completed ? 'Status removed' : 'Status marked');
        }).fail(function () {
            Swal.fire({
                icon: 'error',
                title: 'Save failed',
                text: 'Unable to save repeat status.',
                confirmButtonColor: '#175787',
                customClass: repeatSwalGlass,
                buttonsStyling: true
            });
        });
    }
    $('#reloadRepeatStatus').on('click', loadRepeatStatus);
    $('#repeatStatusBody').on('click', 'tr', function () {
        $(this).addClass('repeat-status-selected').siblings().removeClass('repeat-status-selected');
    });
    $('#repeatStatusGrid').on('mouseenter', 'th, td', function () {
        var columnIndex = this.cellIndex + 1;
        $('#repeatStatusGrid th, #repeatStatusGrid td').removeClass('repeat-status-column-hover');
        $('#repeatStatusGrid th:nth-child(' + columnIndex + '), #repeatStatusGrid td:nth-child(' + columnIndex + ')').addClass('repeat-status-column-hover');
    }).on('mouseleave', function () {
        $('#repeatStatusGrid th, #repeatStatusGrid td').removeClass('repeat-status-column-hover');
    });
    function toggleRepeatStatusCell(cell) {
        var completed = cell.hasClass('repeat-status-completed');

        if (!completed) {
            saveRepeatStatus(cell, completed);
            return;
        }

        Swal.fire({
            title: 'Remove this status?',
            text: 'Are you sure you want to remove this status?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#d33',
            cancelButtonColor: '#6c757d',
            confirmButtonText: 'Yes, remove it',
            customClass: repeatSwalGlass,
            buttonsStyling: true
        }).then(function (result) {
            if (result.isConfirmed) {
                saveRepeatStatus(cell, completed);
            }
        });
    }

    // Laptop / desktop
    $('#repeatStatusBody').on('dblclick', 'td.repeat-status-amount-cell', function (event) {
        event.stopPropagation();
        toggleRepeatStatusCell($(this));
    });

    // Mobile: long-press (~450ms) — double-tap zooms the page, so hold is the reliable gesture
    var longPressTimer = null;
    var longPressFired = false;
    var longPressStartX = 0;
    var longPressStartY = 0;

    function clearLongPress() {
        if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }
        $('#repeatStatusBody td.repeat-status-amount-cell').removeClass('repeat-status-longpress');
    }

    $('#repeatStatusBody').on('touchstart', 'td.repeat-status-amount-cell', function (event) {
        var cell = $(this);
        var touch = event.originalEvent.touches && event.originalEvent.touches[0];
        if (!touch) return;

        longPressFired = false;
        longPressStartX = touch.clientX;
        longPressStartY = touch.clientY;
        clearLongPress();
        cell.addClass('repeat-status-longpress');

        longPressTimer = setTimeout(function () {
            longPressFired = true;
            cell.removeClass('repeat-status-longpress');
            if (navigator.vibrate) {
                try { navigator.vibrate(18); } catch (e) { /* ignore */ }
            }
            toggleRepeatStatusCell(cell);
        }, 450);
    }).on('touchmove', 'td.repeat-status-amount-cell', function (event) {
        var touch = event.originalEvent.touches && event.originalEvent.touches[0];
        if (!touch) return;
        if (Math.abs(touch.clientX - longPressStartX) > 10 || Math.abs(touch.clientY - longPressStartY) > 10) {
            clearLongPress();
        }
    }).on('touchend touchcancel', 'td.repeat-status-amount-cell', function (event) {
        clearLongPress();
        if (longPressFired) {
            event.preventDefault();
            event.stopPropagation();
        }
    });

    function nullableInt(value) { return value === '' || value === undefined || value === null ? null : parseInt(value, 10); }
    loadRepeatStatus();
});
