//ok
$(document).ready(function () {
    var screenWidth = window.screen.width;
    console.log(screenWidth);
    $(".div-responsive").css("height", "69vh", "important");

    var bankFilterQueryParam = 'bankFilter';
    var loadedBudgetRows = [];
    window.selectedBankFilter = new URL(window.location.href).searchParams.get(bankFilterQueryParam) || '';

    function updateBankFilterUrl() {
        var pageUrl = new URL(window.location.href);
        if (window.selectedBankFilter) {
            pageUrl.searchParams.set(bankFilterQueryParam, window.selectedBankFilter);
        } else {
            pageUrl.searchParams.delete(bankFilterQueryParam);
        }
        window.history.replaceState(window.history.state, '', pageUrl.toString());
    }

    var bankFilterGroup = $('<div>').attr('id', 'bankFilterGroup').css({
        display: 'flex',
        gap: '4px',
        height: '27px'
    });
    var bankFilterDropdown = $('<select>')
        .attr({ id: 'ddlBankFilter', 'aria-label': 'Filter by bank' })
        .addClass('form-control form-control-sm')
        .css({ height: '27px', padding: '2px 6px', flex: '1', minWidth: '0', 'font-size': '12px',backgroundColor:'rgb(138 112 178 / 95%)',border:'2px solid white' });
    var clearBankFilterButton = $('<button>')
        .attr({ id: 'btnClearBankFilter', type: 'button', title: 'Clear bank filter', 'aria-label': 'Clear bank filter' })
        .addClass('btn btn-sm btn-outline-secondary')
        .text('x')
        .css({ height: '27px', lineHeight: '1', padding: '2px 8px' });
    bankFilterGroup.append(bankFilterDropdown, clearBankFilterButton);
    $('#divdllOnRender .row > div').first().empty().append(bankFilterGroup);

    function populateBankFilter(data) {
        var banks = [];
        var bankKeys = Object.create(null);

        $.each(data, function (_, item) {
            var bankName = $.trim(item.BankName || '');
            var bankKey = bankName.toLowerCase();
            if (bankName && !bankKeys[bankKey]) {
                bankKeys[bankKey] = true;
                banks.push(bankName);
            }
        });

        banks.sort(function (a, b) { return a.localeCompare(b); });
        bankFilterDropdown.empty().append($('<option>').val('').text('-- All Banks --'));
        $.each(banks, function (_, bankName) {
            bankFilterDropdown.append($('<option>').val(bankName).text(bankName));
        });

        var selectedBank = $.trim(window.selectedBankFilter).toLowerCase();
        if (selectedBank && !bankKeys[selectedBank]) {
            bankFilterDropdown.append($('<option>').val(window.selectedBankFilter).text(window.selectedBankFilter));
        }
        bankFilterDropdown.val(window.selectedBankFilter);
    }

    function renderSelectedBankRows() {
        var selectedBank = $.trim(window.selectedBankFilter).toLowerCase();
        var visibleRows = selectedBank
            ? $.grep(loadedBudgetRows, function (item) {
                return $.trim(item.BankName || '').toLowerCase() === selectedBank;
            })
            : loadedBudgetRows;
        renderBudgetTable(visibleRows);
    }

    bankFilterDropdown.on('change', function () {
        window.selectedBankFilter = $(this).val() || '';
        updateBankFilterUrl();
        renderSelectedBankRows();
    });

    clearBankFilterButton.on('click', function () {
        window.selectedBankFilter = '';
        updateBankFilterUrl();
        bankFilterDropdown.val('');
        renderSelectedBankRows();
    });

    $(document).on("dblclick", "#budgetGroupingHelpIcon", function () {
        bootstrap.Modal.getOrCreateInstance(document.getElementById("budgetGroupingHelpModal")).show();
    });

    var groupMappingCache = [];

    loadGroupMappings();

    $('#budgetGroupingHelpModal').on('shown.bs.modal', function () {
        loadGroupMappingOptions();
        loadGroupMappings();
    });

    //ok
    function loadGroupMappingOptions() {
        ['g1', 'g2', 'g3', 'g4'].forEach(function (groupType, index) {
            var selector = '#mappingG' + (index + 1);
            $.getJSON('/Group/GetGroup', { groupType: groupType })
                .done(function (items) {
                    var select = $(selector).empty().append($('<option>').val('0').text('-- Select ' + groupType.toUpperCase() + ' --'));
                    (items || []).forEach(function (item) {
                        var status = item.IsActive ? '' : ' (Inactive)';
                        select.append($('<option>').val(item.Id).text(item.GroupName + status));
                    });
                })
                .fail(function () { alert('Could not load ' + groupType.toUpperCase() + ' group values.'); });
        });
    }

    //ok
    function loadGroupMappings() {
        $.getJSON('/BudgetGrouping/GetGroupMappingConfigurations')
            .done(function (items) {
                groupMappingCache = items || [];
                renderGroupMappings();
            })
            .fail(function () { alert('Could not load group mapping combinations.'); });
    }

    //ok
    function applyGroupMapping($changedSelect) {
        var changedGroup = 'g' + $changedSelect.attr('id').replace('ddlUpdateG', '').replace('Group', '').toLowerCase();
        var selectedValue = parseInt($changedSelect.val(), 10) || 0;
        if (!selectedValue || !groupMappingCache.length) return;

        var idProperty = changedGroup.toUpperCase() + 'Id';
        var matchingMapping = groupMappingCache.find(function (mapping) {
            return String(mapping.MappingGroup).toLowerCase() === changedGroup &&
                parseInt(mapping[idProperty], 10) === selectedValue;
        });
        if (!matchingMapping) return;

        var suffix = $changedSelect.attr('id').indexOf('Group') !== -1 ? 'Group' : '';
        ['G1', 'G2', 'G3', 'G4'].forEach(function (groupName) {
            if (groupName.toLowerCase() === changedGroup) return;
            $('#ddlUpdate' + groupName + suffix).val(matchingMapping[groupName + 'Id']);
        });
    }

    $(document).on('change', '#ddlUpdateG1, #ddlUpdateG2, #ddlUpdateG3, #ddlUpdateG4, #ddlUpdateG1Group, #ddlUpdateG2Group, #ddlUpdateG3Group, #ddlUpdateG4Group', function () {
        applyGroupMapping($(this));
    });

    //ok
    function renderGroupMappings() {
        var body = $('#groupMappingTable tbody').empty();
        $('#groupMappingCount').text(groupMappingCache.length + (groupMappingCache.length === 1 ? ' saved' : ' saved'));
        if (!groupMappingCache.length) {
            body.append('<tr><td colspan="6" class="text-center group-mapping-empty">No combinations saved yet.</td></tr>');
            return;
        }
        groupMappingCache.forEach(function (item) {
            var row = $('<tr>');
            row.append($('<td>').html('<span class="group-mapping-badge">' + item.MappingGroup + '</span>'));
            row.append($('<td>').text(item.G1Name || '--'));
            row.append($('<td>').text(item.G2Name || '--'));
            row.append($('<td>').text(item.G3Name || '--'));
            row.append($('<td>').text(item.G4Name || '--'));
            var actions = $('<td class="text-end">');
            actions.append($('<button type="button" class="btn btn-sm btn-outline-primary me-1" title="Edit"><i class="bi bi-pencil"></i></button>').on('click', function () { editGroupMapping(item); }));
            actions.append($('<button type="button" class="btn btn-sm btn-outline-danger" title="Delete"><i class="bi bi-trash3"></i></button>').on('click', function () { deleteGroupMapping(item.Id); }));
            row.append(actions);
            body.append(row);
        });
    }

    //ok
    function editGroupMapping(item) {
        $('#groupMappingId').val(item.Id);
        $('#mappingGroup').val(item.MappingGroup);
        $('#mappingG1').val(item.G1Id);
        $('#mappingG2').val(item.G2Id);
        $('#mappingG3').val(item.G3Id);
        $('#mappingG4').val(item.G4Id);
        $('#btnSaveGroupMapping').html('<i class="bi bi-check2-circle"></i> Update combination');
    }

    //ok
    function resetGroupMapping() {
        $('#groupMappingId').val('0');
        $('#mappingGroup').val('0');
        $('.mapping-group-select').val('0');
        $('#btnSaveGroupMapping').html('<i class="bi bi-check2-circle"></i> Save combination');
    }

    $('#btnResetGroupMapping').on('click', resetGroupMapping);
    $('#btnSaveGroupMapping').on('click', function () {
        var data = {
            Id: parseInt($('#groupMappingId').val(), 10) || 0,
            MappingGroup: $('#mappingGroup').val(),
            G1Id: parseInt($('#mappingG1').val(), 10) || 0,
            G2Id: parseInt($('#mappingG2').val(), 10) || 0,
            G3Id: parseInt($('#mappingG3').val(), 10) || 0,
            G4Id: parseInt($('#mappingG4').val(), 10) || 0
        };
        if (data.MappingGroup === '0') { alert('Select a mapping group.'); return; }
        $.post('/BudgetGrouping/SaveGroupMappingConfiguration', data, function (res) {
            if (!res || !res.Success) { alert(res && res.Message ? res.Message : 'Could not save the combination.'); return; }
            resetGroupMapping();
            loadGroupMappings();
        }, 'json').fail(function () { alert('Could not save the combination.'); });
    });

    //ok
    function deleteGroupMapping(id) {
        if (!window.confirm('Delete this group mapping combination?')) return;
        $.post('/BudgetGrouping/DeleteGroupMappingConfiguration', { id: id }, function (res) {
            if (!res || !res.Success) { alert('Could not delete the combination.'); return; }
            loadGroupMappings();
        }, 'json').fail(function () { alert('Could not delete the combination.'); });
    }

    $("#lnkMaximize").click(function () {
        $(".div-responsive").css("height", "74vh", "important");
    });

    $("#lnkMinimize").click(function () {
        $(".div-responsive").css("height", "69vh", "important");
    });

    var selectedBudgetIds = [];  // Global array to store selected IDs

    //ok
    function hideSaveButton() {
        $("#btnSaveBudget").hide();
    }

    //ok
    function showSaveButton() {
        $("#btnSaveBudget").show();
    }

    function showBudgetSearchControls() {
        $("#btnsingleSearch").show();
        $("#btnUpdateBudgetGroup, #btnUpdateBudgetGroupSingle").hide();
        $("#divdllOnRender").show();
        $("#divDDLSingle, #divDDLMulti").hide();
    }

    // global container for uncut group list (name requested)
    var GobalGroupMasterUncut = [];
    var groupMasterLoaded = false;
    var groupMasterRequest = null;

    //var screenWidth = window.screen.width; console.log(screenWidth);

    $("#ddlYear").change(function () {
        updateMonthOptions();
        if (!$('#checkForAll').is(':checked')) {
            GetAllBudgetFromToWithGroup();
        }
    });

    $("#ddlMonth").change(function () {
        if (!$('#checkForAll').is(':checked')) {
            GetAllBudgetFromToWithGroup();
        }
    });

    //ok
    function updateMonthOptions() {
        var selectedYear = parseInt($('#ddlYear').val(), 10);
        var selectedMonth = parseInt($('#ddlMonth').val(), 10) || 0;

        $('#ddlMonth option').each(function () {
            var month = parseInt($(this).val(), 10);
            var shouldDisable = selectedYear === 2024 && month >= 1 && month <= 6;
            $(this).prop('disabled', shouldDisable);
        });

        if (selectedYear === 2024 && selectedMonth >= 1 && selectedMonth <= 6) {
            $('#ddlMonth').val('0');
        }
    }

    updateMonthOptions();

    //ok
    function getAllBudgetForGroupOnly() {
        if (!groupMasterLoaded) {
            GetGroupMasterUncut()
                .done(getAllBudgetForGroupOnly)
                .fail(function () {
                    alert("Could not load group names. Please try again.");
                });
            return;
        }

        var year = $("#ddlYear").val();
        var month = $("#ddlMonth").val();
        var isAll = $('#checkForAll').prop('checked');
        // Get group dropdown values
        var g1 = parseInt($("#searchDDlG1").val(), 10) || 0;
        var g2 = parseInt($("#searchDDlG2").val(), 10) || 0;
        var g3 = parseInt($("#searchDDlG3").val(), 10) || 0;
        var g4 = parseInt($("#searchDDlG4").val(), 10) || 0;
        var searchText = $("#searchTest").val() == '' ? null : $("#searchTest").val();
        // Call API with year=0, month=0 to get all data for group
        $.ajax({
            url: "/Budget/GetAllBudgetFromToWithGroup",
            type: "GET",
            data: { year: 0, month: 0, g1: g1, g2: g2, g3: g3, g4: g4, isAll: isAll, searchText: searchText },
            dataType: "json",
            success: function (res) {
                bindBudgetTable(res || []);
            },
            error: function (xhr, status, error) {
                alert("Error occurred while loading data: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    $("#searchDDlG1, #searchDDlG2, #searchDDlG3, #searchDDlG4").change(function () {
        if ($('#checkForAll').is(':checked')) {
            getAllBudgetForGroupOnly();
        } else {
            GetAllBudgetFromToWithGroup();
        }
    });

    $("#btnsingleSearch").click(function () {
        if ($('#checkForAll').is(':checked')) {
            getAllBudgetForGroupOnly();//checked search from All
        } else {
            GetAllBudgetFromToWithGroup();// current month
        }
    });


    // Hide Update button initially
    $("#btnUpdateBudgetGroup").hide();
    $("#btnUpdateBudgetGroupSingle").hide();

    Get4Group();

    GetGroupMasterUncut()
        .done(setThisYearMonth)
        .fail(function () {
            alert("Could not load group names. Please refresh the page and try again.");
        });



    $("#btnSaveBudget").click(function () {
        if (validateBudget()) {
            InsertBudget();
        }
    });

    $(document).on("keypress", function (e) {
        if (e.which === 13) {
            var $focused = $(e.target);
            if ($focused.hasClass("inline-edit-details")) {
                e.preventDefault();
                var $updateBtn = $focused.closest('td').find(".inline-update-details");
                if ($updateBtn.length > 0) {
                    $updateBtn.click();
                } else {
                    console.error("Could not find the '.inline-update-details' button inside this cell.");
                }
            }
            else {
                let hidId = $('#hidenBudgetID').val();
                if (hidId == 0) {
                    InsertBudget();
                    $('#txtAmt').focus();
                }
                else {
                    UpdateBudgetGroupSingle();
                }
            }
        }
    });

    function syncBudgetGroupSelectionUI() {
        if (selectedBudgetIds.length > 0) {
            hideSaveButton();
            $("#btnsingleSearch").hide();
            $("#btnUpdateBudgetGroupSingle").hide();
            $("#btnUpdateBudgetGroup").show();

            $("#divdllOnRender").hide();
            $("#divDDLSingle").hide();
            $("#divDDLMulti").show();
        }
        else {
            showSaveButton();
            $('#btnsingleSearch').show();
            $('#btnUpdateBudgetGroupSingle').hide();
            $('#btnUpdateBudgetGroup').hide();
            $('#divdllOnRender').show();
            $('#divDDLSingle').hide();
            $('#divDDLMulti').hide();
            $("#chkUpdateVedify").prop('checked', false);
        }
    }

    function syncSelectAllVedifyCheckbox() {
        var total = $(".budget-checkbox").length;
        var checked = $(".budget-checkbox:checked").length;
        $("#chkUpdateVedify").prop('checked', total > 0 && total === checked);
    }

    $(document).on('change', '#chkUpdateVedify', function () {
        var isChecked = $(this).is(':checked');
        selectedBudgetIds = [];

        if (isChecked) {
            $(".budget-checkbox").each(function () {
                $(this).prop('checked', true);
                var id = parseInt($(this).attr('data-id'), 10);
                if (!isNaN(id) && $.inArray(id, selectedBudgetIds) === -1) {
                    selectedBudgetIds.push(id);
                }
            });
        } else {
            $(".budget-checkbox").prop('checked', false);
        }

        syncBudgetGroupSelectionUI();
        console.log("Selected Budget IDs:", selectedBudgetIds);
    });

    $(document).on('click', '.budget-checkbox', function () {
        // Show the update button when any checkbox is clicked
        //$("#btnUpdateBudgetGroup").show();

        var id = parseInt($(this).attr('data-id'));
        var isChecked = $(this).is(':checked');

        if (isChecked) {
            // Add to array if not already present
            if ($.inArray(id, selectedBudgetIds) === -1) {
                selectedBudgetIds.push(id);
            }
        } else {
            // Remove from array
            selectedBudgetIds = $.grep(selectedBudgetIds, function (value) {
                return value !== id;
            });
        }

        syncSelectAllVedifyCheckbox();
        syncBudgetGroupSelectionUI();
        console.log("Selected Budget IDs:", selectedBudgetIds);
    });

    // Modal HTML injection (only once)
    if ($('#customEditModal').length === 0) {
        var modalHtml = `
        <div id="customEditModal" style="display:none; position:fixed; z-index:99999; left:0; top:0; width:100vw; height:100vh; background:rgba(0,0,0,0.3);">
            <div style="background:#fff; margin:10% auto; padding:20px; border-radius:8px; width:320px; position:relative; box-shadow:0 0 10px #333;">
                <input type="hidden" id="modalHiddenId" />
                <label for="modalEditInput">Edit Details:</label>
                <input type="text" id="modalEditInput" class="form-control" style="margin-bottom:10px;" />
                <button id="modalUpdateBtn" class="btn btn-primary" style="margin-right:10px;">Update</button>
                <button id="modalCloseBtn" class="btn btn-secondary">Close</button>
            </div>
        </div>`;
        $('body').append(modalHtml);
    }

    if ($('#moveBudgetModal').length === 0) {
        var moveBudgetModalHtml = `
        <div id="moveBudgetModal" class="move-budget-modal" style="display:none;">
            <div class="move-budget-dialog" role="dialog" aria-modal="true" aria-labelledby="moveBudgetTitle">
                <div class="move-budget-heading">
                    <div>
                        <span class="move-budget-kicker">Budget transfer</span>
                        <h2 id="moveBudgetTitle">Move to M IN</h2>
                    </div>
                    <button type="button" id="moveBudgetCloseBtn" class="move-budget-close" aria-label="Close">&times;</button>
                </div>
                <input type="hidden" id="moveBudgetId" />
                <div class="move-budget-field">
                    <label for="moveBudgetDate">Date and time</label>
                    <input type="datetime-local" id="moveBudgetDate" class="form-control" />
                </div>
                <div class="move-budget-field">
                    <label for="moveBudgetAmount">Amount</label>
                    <input type="number" step="0.01" id="moveBudgetAmount" class="form-control" />
                </div>
                <div class="move-budget-field">
                    <label for="moveBudgetDetails">Details</label>
                    <input type="text" id="moveBudgetDetails" class="form-control" />
                </div>
                <div class="move-budget-actions">
                    <button id="moveBudgetUpdateBtn" class="btn move-budget-update"><i class="fa-solid fa-arrow-right"></i> Update to zero</button>
                    <button id="moveBudgetCancelBtn" class="btn move-budget-cancel">Cancel</button>
                </div>
            </div>
        </div>`;
        $('body').append(moveBudgetModalHtml);
    }

    //with double click open popup
    // Inline edit for Details cell
    $(document).on('dblclick', '.doubleClick', function () {
        var $td = $(this);
        // Prevent multiple editors
        if ($td.find('.inline-edit-details').length > 0) return;
        var titleValue = $td.attr('title');   // get title value (ID)
        var valueOfTd = $td.text();
        // Save original for cancel
        $td.data('original-content', valueOfTd);
        // Build inline editor
        var editorHtml = `
                <input type="text" class="inline-edit-details form-control" value="${valueOfTd.replace(/"/g, '&quot;')}" style="width:76%; height:24px; font-size:12px; padding:2px 4px; display:inline-block; vertical-align:middle;" />
                <button class="btn btn-success inline-update-details" data-id="${titleValue}" style="margin-left:4px; padding:2px 8px; font-size:12px; height:26px; line-height:1;">U</button>
                <button class="btn btn-secondary inline-cancel-details" style="margin-left:2px; padding:2px 8px; font-size:12px; height:26px; line-height:1;">x</button>
            `;
        $td.html(editorHtml);
        $td.find('input').focus();
    });

    // Close modal

    // Cancel inline edit
    $(document).on('click', '.inline-cancel-details', function (e) {
        var $td = $(this).closest('td');
        var original = $td.data('original-content');
        $td.html(original);
    });

    // Update inline edit: call backend to update
    $(document).on('click', '.inline-update-details', function (e) {
        var $td = $(this).closest('td');
        var id = $(this).data('id');
        var newVal = $td.find('input').val();
        // AJAX call to update details
        $.ajax({
            url: '/Budget/UpdateText',
            type: 'POST',
            contentType: 'application/json; charset=utf-8',
            data: JSON.stringify({ id: id, details: newVal }),
            dataType: 'json',
            success: function (res) {
                if (res && res.Success) {
                    $td.html(newVal);
                    showMessage('Updated');
                } else {
                    showMessageError();
                    $td.html($td.data('original-content'));
                }
            },
            error: function () {
                showMessageError();
                $td.html($td.data('original-content'));
            }
        });
    });

    $(document).on('click', '.move-budget-to-month-in', function (e) {
        e.preventDefault();
        var $icon = $(this);
        var budgetDate = $icon.data('date') || '';
        $('#moveBudgetId').val($icon.data('id'));
        $('#moveBudgetDate').val(budgetDate ? budgetDate.replace(' ', 'T').substring(0, 16) : '');
        $('#moveBudgetAmount').val($icon.data('amount'));
        $('#moveBudgetDetails').val($icon.data('details'));
        $('#moveBudgetModal').fadeIn(100);
    });

    $(document).on('click', '#moveBudgetCancelBtn', function () {
        $('#moveBudgetModal').fadeOut(100);
    });

    $(document).on('click', '#moveBudgetCloseBtn', function () {
        $('#moveBudgetModal').fadeOut(100);
    });

    $(document).on('click', '#moveBudgetUpdateBtn', function () {
        var model = {
            BudgetId: parseInt($('#moveBudgetId').val(), 10),
            DateIn: $('#moveBudgetDate').val() || null,
            AmountIn: parseFloat($('#moveBudgetAmount').val()) || 0,
            DetailsIn: $('#moveBudgetDetails').val()
        };

        if (!model.BudgetId || !model.DateIn || model.AmountIn < 0) {
            alert('Please enter a valid date and amount.');
            return;
        }

        $.ajax({
            url: '/Budget/MoveBudgetToMonthIn',
            type: 'POST',
            contentType: 'application/json; charset=utf-8',
            data: JSON.stringify(model),
            dataType: 'json',
            success: function (res) {
                if (res && res.Success) {
                    $('#moveBudgetModal').fadeOut(100);
                    showMessage('Moved to M IN');
                    GetAllBudgetFromToWithGroup();
                } else {
                    showMessageError();
                }
            },
            error: function () {
                showMessageError();
            }
        });
    });

    // Update button click
    $(document).on('click', '#modalUpdateBtn', function () {
        var id = $('#modalHiddenId').val();
        // You can add your update logic here, for now just alert
        alert('Selected Row ID: ' + id);
        $('#customEditModal').fadeOut(100);
    });

    $(document).on("keydown", ".only-numeric", function (e) {

        // Allow: backspace, delete, tab, escape, enter
        if (
            $.inArray(e.keyCode, [8, 9, 13, 27, 46]) !== -1 ||
            // Allow: Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+X
            (e.ctrlKey === true && $.inArray(e.keyCode, [65, 67, 86, 88]) !== -1) ||
            // Allow: home, end, left, right
            (e.keyCode >= 35 && e.keyCode <= 39)
        ) {
            return;
        }

        // Allow minus (-) only at the beginning
        if (e.keyCode === 189 || e.keyCode === 109) { // - key
            if ($(this).val().length !== 0) {
                e.preventDefault();
            }
            return;
        }

        // Allow decimal point (.)
        if (e.keyCode === 190 || e.keyCode === 110) {
            // Prevent more than one dot
            if ($(this).val().indexOf('.') !== -1) {
                e.preventDefault();
            }
            return;
        }

        // Block anything that is not a number (0–9)
        if (
            (e.shiftKey || (e.keyCode < 48 || e.keyCode > 57)) &&
            (e.keyCode < 96 || e.keyCode > 105)
        ) {
            e.preventDefault();
        }
    });

    let previousSelectTrID = 0;
    $(document).on('click', '.no-css', function () {
        $('.no-css').removeClass('dynamic-bg-tr');
        $(this).addClass('dynamic-bg-tr');
        previousSelectTrID = $(this).attr('id');
    });



    //ok
    function validateBudget() {
        var year = $("#ddlYear").val();
        var month = $("#ddlMonth").val();
        var spendDate = $("#txtDate").val();
        var amount = $("#txtAmt").val();
        var details = $("#txtDetails").val();

        if (year === "0" || year === "") {
            alert("Please select a Year");
            $("#ddlYear").focus();
            return false;
        }

        if (month === "0" || month === "") {
            alert("Please select a Month");
            $("#ddlMonth").focus();
            return false;
        }

        if (spendDate.trim() === "") {
            alert("Please select a Spend Date");
            $("#txtDate").focus();
            return false;
        }

        if (amount.trim() === "" || isNaN(amount)) {
            alert("Please enter a valid Amount");
            $("#txtAmt").focus();
            return false;
        }

        if (details.trim() === "") {
            alert("Please enter Details");
            $("#txtDetails").focus();
            return false;
        }

        return true;
    }

    //ok
    function InsertBudget() {
        globalSave = 1
        let obj = {
            Year: parseInt($("#ddlYear").val()),
            Month: parseInt($("#ddlMonth").val()),
            SpendDate: $("#txtDate").val(),
            Amount: parseFloat($("#txtAmt").val()),
            Details: $("#txtDetails").val(),
            G1: 0,
            G2: 0,
            G3: 0,
            G4: 0
        };
        $.ajax({
            url: "/Budget/InsertBudget",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(obj),
            dataType: "json",
            success: function (rowIffected) {
                if (rowIffected > 0) {
                    showMessage(rowIffected);
                    fnClearAmtDetails();
                    GetAllBudgetFromToWithGroup();
                } else {
                    showMessageError();
                }
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    //ok
    function fnClearAmtDetails() {
        //$("#ddlYear").val("0");
        //$("#ddlMonth").val("0");
        //$("#txtDate").val("");
        $("#txtAmt").val("");
        $("#txtDetails").val("");
        //$("#searchDDlG1").val("-- G1 --");
        //$("#searchDDlG2").val("-- G2 --");
        //$("#searchDDlG3").val("-- G3 --");
        //$("#searchDDlG4").val("-- G4 --");
        //$("#hidenBudgetID").val("");
    }

    //new
    //ok
    function showMessage(msgv) {

        // Create message box
        var msg = $('<div id="tempMessage">complete ' + msgv + '</div>');

        // Style it like an alert popup
        msg.css({
            position: 'fixed',
            top: '19%',
            right: '40%',
            padding: '12px 20px',
            background: '#4CAF50',
            color: '#fff',
            'font-weight': 'bold',
            'border-radius': '6px',
            'z-index': 999999,
            'box-shadow': '0 0 8px rgba(0,0,0,0.3)'
        });

        // Append to body
        $('body').append(msg);

        // Remove after 1 second
        setTimeout(function () {
            $('#tempMessage').fadeOut(300, function () {
                $(this).remove();
            });
        }, 1000);
    }

    //ok
    function showMessageError() {

        // Create message box
        var msg = $('<div id="tempMessage">error !!!</div>');

        // Style it like an alert popup
        msg.css({
            position: 'fixed',
            top: '12%',
            right: '27%',
            padding: '12px 244px',
            background: '#FF0000',
            color: '#fff',
            'font-weight': 'bold',
            'border-radius': '6px',
            'z-index': 999999,
            'box-shadow': '0 0 8px rgba(0,0,0,0.3)'
        });

        // Append to body
        $('body').append(msg);

        // Remove after 1 second
        setTimeout(function () {
            $('#tempMessage').fadeOut(300, function () {
                $(this).remove();
            });
        }, 1000);
    }

    $(document).on('click', '.class-btnViewBudget', function () {
        
        // Show the update button when any checkbox is clicked
        $("#btnUpdateBudgetGroupSingle").show();
        hideSaveButton();
        var id = parseInt($(this).attr('data-id'));

        $.ajax({
            url: "/Budget/GetBudgetById",
            type: "GET",
            contentType: "application/json; charset=utf-8",
            data: { id: id },
            success: function (res) {
                if (res) {
                    bindBudgetDetails(res); // Bind the result to the fields

                    //div
                    $("#btnsingleSearch").hide();
                    $("#btnUpdateBudgetGroupSingle").show();
                    $("#btnUpdateBudgetGroup").hide();
                    //btns
                    $("#divdllOnRender").hide();
                    $("#divDDLSingle").show();
                    $("#divDDLMulti").hide();
                } else {
                    alert("Budget not found.");
                }
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
                console.log(xhr.responseText);
            }
        });

    });

    // bind Update Single button
    //$("#btnUpdateBudgetGroupSingle").hide(); // ensure hidden on load

    //$("#lnkMinimize").click(function () {
    //    $(".table-responsive").css("max-height", "62vh");
    //});

    $("#btnUpdateBudgetGroupSingle").off('click').on('click', function () {
        UpdateBudgetGroupSingle();
    });

    //ok
    function UpdateBudgetGroupSingle() {
        var id = parseInt($("#hidenBudgetID").val()) || 0;
        if (id === 0) {
            alert("No record selected to update.");
            return;
        }

        // build model from inputs
        var model = {
            Id: id,
            Year: parseInt($("#ddlYear").val()) || 0,
            Month: parseInt($("#ddlMonth").val()) || 0,
            SpendDate: $("#txtDate").val() ? $("#txtDate").val() : null,
            Amount: $("#txtAmt").val() ? parseFloat($("#txtAmt").val()) : 0,
            Details: $("#txtDetails").val() || null,
            G1: $("#ddlUpdateG1").val() && $("#ddlUpdateG1").val() !== "0" ? parseInt($("#ddlUpdateG1").val()) : (null),
            G2: $("#ddlUpdateG2").val() && $("#ddlUpdateG2").val() !== "0" ? parseInt($("#ddlUpdateG2").val()) : (null),
            G3: $("#ddlUpdateG3").val() && $("#ddlUpdateG3").val() !== "0" ? parseInt($("#ddlUpdateG3").val()) : (null),
            G4: $("#ddlUpdateG4").val() && $("#ddlUpdateG4").val() !== "0" ? parseInt($("#ddlUpdateG4").val()) : (null)
        };

        $.ajax({
            url: "/Budget/UpdateBudgetById",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(model),
            dataType: "json",
            success: function (rowIffected) {
                if (rowIffected > 0) {
                    // refresh list and reset UI
                    GetAllBudgetFromToWithGroup();
                    showBudgetSearchControls();
                    showSaveButton();
                    fnClearAmtDetails();
                    $("#hidenBudgetID").val("");
                    showMessage(rowIffected);

                    $("#ddlUpdateG1").val(0);
                    $("#ddlUpdateG2").val(0);
                    $("#ddlUpdateG3").val(0);
                    $("#ddlUpdateG4").val(0);

                } else {
                    showMessageError();
                }

                //if (res && res.Success) {
                //    alert("Record updated successfully.");
                //    // refresh list and reset UI
                //    GetAllBudgetFromToWithGroup();
                //    $("#btnUpdateBudgetGroupSingle").hide();
                //    fnClearAmtDetails();
                //    $("#hidenBudgetID").val("");
                //} else {
                //    alert("Update failed.");
                //}
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    // Handle Update Groups button click
    $("#btnUpdateBudgetGroup").click(function () {
        if (selectedBudgetIds.length === 0) {
            alert("Please select at least one budget record");
            return;
        }

        // Get dropdown values
        var g1 = $("#ddlUpdateG1Group").val();
        var g2 = $("#ddlUpdateG2Group").val();
        var g3 = $("#ddlUpdateG3Group").val();
        var g4 = $("#ddlUpdateG4Group").val();

        // Check if at least one dropdown has a value selected (not default)
        if (!g1 && !g2 && !g3 && !g4) {
            alert("Please select at least one group");
            return;
        }

        UpdateBudgetGroups();
    });

    $("#btnUpdateVedify").click(function () {
        if (selectedBudgetIds.length === 0) {
            alert("Please select at least one budget record");
            return;
        }

        var idsToVerify = selectedBudgetIds.slice();

        $.ajax({
            url: "/Budget/UpdateBudgetVerificationByIds",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify({ budgetIds: idsToVerify, isVerified: true }),
            dataType: "json",
            success: function (rowIffected) {
                if (rowIffected > 0) {
                    $.each(idsToVerify, function (_, id) {
                        $("#" + id).find(".not-validated-row, .validated-row")
                            .replaceWith("<i class='fa-solid fa-lock validated-row'></i>");
                    });

                    showMessage(rowIffected);
                    selectedBudgetIds = [];
                    $(".budget-checkbox").prop('checked', false);
                    $("#chkUpdateVedify").prop('checked', false);
                    syncBudgetGroupSelectionUI();
                    showSaveButton();
                } else {
                    showMessageError();
                }
            },
            error: function () {
                showMessageError();
            }
        });
    });



    // Double-click to toggle IsVerified
    $(document).on('dblclick', '.validated-row', function () {
        var $tr = $(this).closest('tr');
        var id = $tr.attr('id');
        if (!id) return;
        $.ajax({
            url: '/Budget/UpdateBudgetVerificationById',
            type: 'POST',
            contentType: 'application/json; charset=utf-8',
            data: JSON.stringify({ Id: parseInt(id), IsVerified: false }),
            dataType: 'json',
            success: function (res) {
                if (res > 0) {
                    showMessage('Marked as not validated');
                    GetAllBudgetFromToWithGroup();
                } else {
                    showMessageError();
                }
            },
            error: function () {
                showMessageError();
            }
        });
    });

    $(document).on('dblclick', '.not-validated-row', function () {
        var $tr = $(this).closest('tr');
        var id = $tr.attr('id');
        if (!id) return;
        $.ajax({
            url: '/Budget/UpdateBudgetVerificationById',
            type: 'POST',
            contentType: 'application/json; charset=utf-8',
            data: JSON.stringify({ Id: parseInt(id), IsVerified: true }),
            dataType: 'json',
            success: function (res) {
                if (res > 0) {
                    showMessage('Marked as validated');
                    GetAllBudgetFromToWithGroup();
                } else {
                    showMessageError();
                }
            },
            error: function () {
                showMessageError();
            }
        });
    });

    // ... rest of existing functions ...
    //ok
    function bindBudgetDetails(data) {
        if (data) {
            $("#ddlYear").val(data.Year);
            $("#ddlMonth").val(data.Month);
            //----------------------------------------------------------------------------------
            var outputDate = ToInputDateFormat(data.SpendDate);
            $("#txtDate").val(outputDate);
            $("#txtAmt").val(data.Amount);
            $("#txtDetails").val(data.Details);
            $("#hidenBudgetID").val(data.Id);

            // Bind G1, G2, G3, G4 dropdowns
            $("#ddlUpdateG1").val(data.G1);
            $("#ddlUpdateG2").val(data.G2);
            $("#ddlUpdateG3").val(data.G3);
            $("#ddlUpdateG4").val(data.G4);
        }
    }

    //ok
    function ToInputDateFormat(dotNetDate) {
        // Extract the ticks from /Date(1763317800000)/
        var timestamp = parseInt(dotNetDate.replace(/[^0-9]/g, ""));

        // Create a JS date
        var date = new Date(timestamp);

        // Format yyyy-mm-dd
        var yyyy = date.getFullYear();
        var mm = ("0" + (date.getMonth() + 1)).slice(-2);
        var dd = ("0" + date.getDate()).slice(-2);

        return `${yyyy}-${mm}-${dd}`;
    }

    //ok
    function UpdateBudgetGroups() {
        var g1 = $("#ddlUpdateG1Group").val();
        var g2 = $("#ddlUpdateG2Group").val();
        var g3 = $("#ddlUpdateG3Group").val();
        var g4 = $("#ddlUpdateG4Group").val();

        var obj = {
            budgetIds: selectedBudgetIds,
            g1: g1 ? parseInt(g1) : null,
            g2: g2 ? parseInt(g2) : null,
            g3: g3 ? parseInt(g3) : null,
            g4: g4 ? parseInt(g4) : null
        };

        $.ajax({
            url: "/Budget/UpdateBudgetGroups",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(obj),
            dataType: "json",
            success: function (rowIffected) {
                if (rowIffected > 0) {
                    showMessage(rowIffected);

                    // Clear selections
                    selectedBudgetIds = [];
                    $(".budget-checkbox").prop('checked', false);
                    $("#chkUpdateVedify").prop('checked', false);
                    showBudgetSearchControls();
                    showSaveButton();

                    // Reset dropdowns
                    $("#ddlUpdateG1Group").val(0);
                    $("#ddlUpdateG2Group").val(0);
                    $("#ddlUpdateG3Group").val(0);
                    $("#ddlUpdateG4Group").val(0);

                    // Reload table
                    GetAllBudgetFromToWithGroup();
                } else {
                    alert("Error: Failed to update budget groups");
                }
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    //ok
    function Get4Group() {
        $.ajax({
            url: "/Budget/Get4Group",
            type: "GET",
            dataType: "json",
            success: function (res) {
                if (res) {
                    // Populate G1 dropdown
                    if (res.G1Groups && res.G1Groups.length > 0) {
                        $.each(res.G1Groups, function (idx, item) {
                            $("#searchDDlG1").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG1").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG1Group").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                        });
                    }

                    // Populate G2 dropdown
                    if (res.G2Groups && res.G2Groups.length > 0) {
                        $.each(res.G2Groups, function (idx, item) {
                            $("#searchDDlG2").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG2").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG2Group").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));

                        });
                    }

                    // Populate G3 dropdown
                    if (res.G3Groups && res.G3Groups.length > 0) {
                        $.each(res.G3Groups, function (idx, item) {
                            $("#searchDDlG3").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG3").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG3Group").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));

                        });
                    }

                    // Populate G4 dropdown
                    if (res.G4Groups && res.G4Groups.length > 0) {
                        $.each(res.G4Groups, function (idx, item) {
                            $("#searchDDlG4").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG4").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                            $("#ddlUpdateG4Group").append($('<option></option>').attr('value', item.GroupId).text(item.GroupName));
                        });
                    }

                    $('#divDDLSingle').hide()
                    $('#divDDLMulti').hide()
                }
            },
            error: function (xhr, status, error) {
                alert("Error loading groups: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    //execute on page load
    //ok
    function GetAllBudgetFromToWithGroup() {
        if (!groupMasterLoaded) {
            GetGroupMasterUncut()
                .done(GetAllBudgetFromToWithGroup)
                .fail(function () {
                    alert("Could not load group names. Please try again.");
                });
            return;
        }

        var year = $("#ddlYear").val();
        var month = $("#ddlMonth").val();
        var isAll = $('#checkForAll').prop('checked');

        var g1 = parseInt($("#searchDDlG1").val(), 10) || 0;
        var g2 = parseInt($("#searchDDlG2").val(), 10) || 0;
        var g3 = parseInt($("#searchDDlG3").val(), 10) || 0;
        var g4 = parseInt($("#searchDDlG4").val(), 10) || 0;
        var searchText = $("#searchTest").val() == '' ? null : $("#searchTest").val();

        if (year === "0" || month === "0") {
            //alert("Please select Year and Month first");
            return;
        }

        $.ajax({
            url: "/Budget/GetAllBudgetFromToWithGroup",
            type: "GET",
            data: { year: year, month: month, g1: g1, g2: g2, g3: g3, g4: g4, isAll: isAll, searchText: searchText },
            dataType: "json",
            success: function (res) {
                bindBudgetTable(res || []);
            },
            error: function (xhr, status, error) {
                alert("Error occurred while loading data: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    //ok
    function extractNameById(groupId) {
        return GetGroupMasterNameById(groupId);
    }

    //binding all rows to table
    //ok
    function bindBudgetTable(data) {
        loadedBudgetRows = data || [];
        populateBankFilter(loadedBudgetRows);
        renderSelectedBankRows();
    }

    function renderBudgetTable(data) {
        if (!data || data.length === 0) {
            $("#gridTableBudget tbody").html("<tr><td colspan='10' style='text-align:center;'>No records found</td></tr>");
            getTotalSum();
            return;
        }

        var html = "";
        var i = 1;
        $.each(data, function (idx, item) {
            //var sssss = extractNameById(item.G1); //GetGroupMasterNameById(item.G1);

            var spendDate = item.SpendDateText || item.SpendDate ? ToDateAndDay(item.SpendDateText || item.SpendDate) : "";
            var amount = item.Amount; //formatAmount(item.Amount);
            var dayClassMain = ToDayExtraction(spendDate);
            var dayClass = getDayClass(dayClassMain);
            var g2save = (item.G2 == '3') ? "amt-save" : "";
            var IsSafeDiv = item.IsVerified ?
            "<i class='fa-solid fa-lock validated-row'></i>"
            : "<i class='fa-solid fa-xmark not-validated-row'></i>";

            html += "<tr class='no-css id-" + item.Id + "' id='" + item.Id + "'>";

            // --- ICON COLUMN ---
            html += "<td class='" + dayClass + "'>";
            //html += IsSafeDiv;
            html += "<a href='#' class='text-success class-btnViewBudget' data-id='" + item.Id + "'>";
            html += "<i class='fa-solid fa-eye'></i></a>";
            html += "<span class='bar-padding'>|</span>";
            html += "<a href='#' class='text-danger class-btnDeleteBudget' data-id='" + item.Id + "'>";
            html += "<i class='fa-regular fa-trash-can'></i></a>";
            html += "</td>";

            // --- DATE COLUMN ---
            html += "<td class='bg-main-day-" + dayClassMain + " budget-date-cell' data-id='" + item.Id + "' data-spend-date='" + (item.SpendDateText || item.SpendDate || "") + "'>" + spendDate + "</td>";

            // --- AMOUNT COLUMN ---
            html += "<td class='amt-class " + g2save + " " + dayClass + "' style='text-align:right;'>" + amount + "</td>";

            // --- CHECKBOX COLUMN ---
            html += "<td class='" + dayClass + "'>";
            html += "<input type='checkbox' class='budget-checkbox' data-id='" + item.Id + "' />";
            html += "" + IsSafeDiv + " </td>";

            // --- DETAILS COLUMN ---
            var details = item.Details || "";
            var detailsAttribute = details.replace(/&/g, "&amp;").replace(/'/g, "&#39;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
            var moveIcon = details.indexOf("<==") !== -1
                ? " <a href='#' class='text-primary move-budget-to-month-in' data-id='" + item.Id + "' data-date='" + (item.SpendDateText || "") + "' data-amount='" + item.Amount + "' data-details='" + detailsAttribute + "' title='Move to M IN'><i class='fa-solid fa-arrow-right-arrow-left'></i></a>"
                : "";
            html += "<td class='" + dayClass + " doubleClick' title=" + item.Id + " >" + details + moveIcon + "</td>";

            // --- BANKNAME COLUMN ---
            html += `<td class='${dayClass} bank-name-cell' data-id='${item.Id}'>${item.BankName ? `<div class='div-bank'>${item.BankName}</div>` : `<span class='bank-name-placeholder' title='Double-click to add bank'>-</span>`}</td>`;

            // --- G1 COLUMN ---
            const itmClass = parseInt(item.G1) > 56 ? '14' : item.G1;
            html += `<td class="${dayClass}"><div class="div-g1-c${itmClass}">${extractNameById(item.G1) || ""}</div></td>`;

            // --- G2 COLUMN (with style div like sample) ---
            html += "<td class='" + dayClass + "'>";
            html += `<div class='div-g2-c${item.G2}'>` + (item.G2 === 4 ? `<span class='blink'>${extractNameById(item.G2) || ""}</span>` : (extractNameById(item.G2) || "")) + `</div>`;
            html += "</td>";

            // --- G3 COLUMN ---
            html += `<td class="${dayClass}">${item.G3 && extractNameById(item.G3) ? `<div class='div-g3'>${extractNameById(item.G3)}</div>` : ''}</td>`;

            // --- G4 COLUMN (Repeat style box) ---
            html += "<td class='" + dayClass + "'> <div class='div-g4-c" + item.G4 + "'>" + (extractNameById(item.G4) || "") + "</div> </td>";

            html += "</tr>";

        });

        $("#gridTableBudget tbody").html(html);
        selectToLast();
        //'no-css id-2738'
        $("tr.no-css.id-" + previousSelectTrID).addClass("dynamic-bg-tr");
        //$('#tblExpensive > #' + previousSelectTrID).addClass('dynamic-bg-tr');

        getTotalSum();

        //$("#gridTableBudget tbody").addClass("flex-reverse");

        // Attach event handlers to dynamically added elements
        $(document).off('click', '.class-btnDeleteBudget').on('click', '.class-btnDeleteBudget', function (e) {
            e.preventDefault();
            var id = $(this).data('id');
            DeleteBudgetById(id);
        });

        $(document).off('click', '.class-btnUpdateBudget').on('click', '.class-btnUpdateBudget', function (e) {
            e.preventDefault();
            var id = $(this).data('id');
            GetBudgetById(id);
        });

    }

    //31 Oct 2025 (Fri)
    //ok
    function ToDateAndDay(jsonDate) {
        if (!jsonDate) return "";

        var databaseDate = jsonDate.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
        var date;
        if (databaseDate) {
            date = new Date(Date.UTC(parseInt(databaseDate[1], 10), parseInt(databaseDate[2], 10) - 1, parseInt(databaseDate[3], 10), parseInt(databaseDate[4], 10), parseInt(databaseDate[5], 10), parseInt(databaseDate[6] || '0', 10)));
        } else {
            var ticks = parseInt(jsonDate.replace(/\/Date\((\d+)\)\//, "$1"));
            date = new Date(ticks);
        }

        var istOptions = {
            timeZone: databaseDate ? 'UTC' : 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        };

        var formatter = new Intl.DateTimeFormat('en-IN', istOptions);
        var parts = formatter.formatToParts(date);

        var d = parts.find(p => p.type === 'day').value;
        var m = parts.find(p => p.type === 'month').value;
        var y = parts.find(p => p.type === 'year').value;
        var h = parts.find(p => p.type === 'hour').value;
        var min = parts.find(p => p.type === 'minute').value;
        var dayPeriod = parts.find(p => p.type === 'dayPeriod').value;

        var dayName = new Intl.DateTimeFormat('en-IN', { timeZone: databaseDate ? 'UTC' : 'Asia/Kolkata', weekday: 'short' }).format(date);

        return `${d} ${m} ${y} (${dayName}) ${h}:${min} ${dayPeriod.toUpperCase()}`;
    }
    //function ToDateAndDay(jsonDate) {
    //    if (!jsonDate) return "";

    //    // Extract ticks from /Date(1762626600000)/
    //    var ticks = parseInt(jsonDate.replace(/\/Date\((\d+)\)\//, "$1"));
    //    var date = new Date(ticks);

    //    // --- Base Date Components (Runs for all dates) ---
    //    var day = date.getDate();
    //    var year = date.getFullYear();

    //    // Short month names
    //    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    //        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    //    // Day names (3 letters)
    //    var days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    //    var monthName = months[date.getMonth()];
    //    var dayName = days[date.getDay()];

    //    // Ensure day always has a leading zero if below 10 (e.g., "05" instead of "5")
    //    var strDay = day < 10 ? '0' + day : day;

    //    // Construct the base format: "31 Oct 2025 (Fri)"
    //    var formattedResult = `${strDay} ${monthName} ${year} (${dayName})`;

    //    // Set the target comparison date: 22 May 2026 (00:00:00 Local Time)
    //    var targetDate = new Date(2026, 4, 19); // Month is 0-indexed (4 = May)

    //    // --- Conditional Time Extension ---
    //    // Check if the date is greater than or equal to 22 May 2026
    //    if (date >= targetDate) {
    //        var hours = date.getHours();
    //        var minutes = date.getMinutes();
    //        var ampm = hours >= 12 ? 'PM' : 'AM';

    //        // Convert 24-hour format to 12-hour format
    //        hours = hours % 12;
    //        hours = hours ? hours : 12; // The hour '0' should be '12'

    //        // Pad single-digit hours and minutes with a leading zero
    //        var strHours = hours < 10 ? '0' + hours : hours;
    //        var strMinutes = minutes < 10 ? '0' + minutes : minutes;

    //        // Append the time to the base date string
    //        formattedResult += ` ${strHours}:${strMinutes} ${ampm}`;
    //    }

    //    // --- Clean up 12:00 AM ---
    //    // If the result ends with " 12:00 AM", remove it
    //    return formattedResult.replace(/ 12:00 AM$/, "");
    //}


    //function ToDateAndDay(jsonDate) {
    //    if (!jsonDate) return "";

    //    // Extract ticks from /Date(1762626600000)/
    //    var ticks = parseInt(jsonDate.replace(/\/Date\((\d+)\)\//, "$1"));

    //    var date = new Date(ticks);

    //    // Day, Month, Year
    //    var day = date.getDate();
    //    var year = date.getFullYear();

    //    // Short month names
    //    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    //        "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    //    // Day names (3 letters)
    //    var days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    //    var monthName = months[date.getMonth()];
    //    var dayName = days[date.getDay()];

    //    // Final output
    //    return `${day} ${monthName} ${year} (${dayName})`;
    //}

    //ok
    function DeleteBudgetById(id) {
        if (!confirm("Are you sure you want to delete this record?")) return;

        $.ajax({
            url: "/Budget/DeleteBudgetById",
            type: "POST",
            data: { id: id },
            dataType: "json",
            success: function (res) {
                if (res && res.Success) {
                    showMessage(' deleted.')
                    GetAllBudgetFromToWithGroup();
                } else {
                    alert("Error: Failed to delete record");
                }
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
            }
        });
    }

    //ok
    function GetBudgetById(id) {
        $.ajax({
            url: "/Budget/GetBudgetById",
            type: "GET",
            data: { id: id },
            dataType: "json",
            success: function (item) {
                if (item) {
                    $("#hidenBudgetID").val(item.Id);
                    $("#ddlYear").val(item.Year);
                    $("#ddlMonth").val(item.Month);
                    $("#txtDate").val(formatDateForInput(item.SpendDate));
                    $("#txtAmt").val(item.Amount);
                    $("#txtDetails").val(item.Details || "");
                    if (item.G1) $("#searchDDlG1").val(item.G1);
                    if (item.G2) $("#searchDDlG2").val(item.G2);
                    if (item.G3) $("#searchDDlG3").val(item.G3);
                    if (item.G4) $("#searchDDlG4").val(item.G4);

                    // Change button to Update mode (optional - implement as needed)
                    $('html,body').animate({ scrollTop: 0 }, 'fast');
                } else {
                    alert("Record not found");
                }
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
            }
        });
    }

    //not
    function formatDate(val) {
        if (!val) return "";
        var d = new Date(val);
        if (isNaN(d)) return val;
        var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return (d.getDate()) + ' ' + months[d.getMonth()] + ' ' + days[d.getDay()];
    }

    //ok
    function formatDateForInput(val) {

        if (!val) return "";
        var d = new Date(val);
        if (isNaN(d)) return '';
        var yyyy = d.getFullYear();
        var mm = ('0' + (d.getMonth() + 1)).slice(-2);
        var dd = ('0' + d.getDate()).slice(-2);
        return yyyy + '-' + mm + '-' + dd;
    }

    //not
    function formatAmount(val) {
        if (!val) return "0.00";
        return parseFloat(val).toFixed(2);
    }

    //date to small day sun
    //ok
    function ToDayExtraction(dateString) {
        if (!dateString) return "";

        // Find the part inside parentheses ( )
        var match = dateString.match(/\((.*?)\)/);

        if (match && match[1]) {
            return match[1].toLowerCase();  // return in lowercase
        }

        return "";
    }

    //convert day to class bg-day-sun
    //ok
    function getDayClass(dayName) {
        switch (dayName) {
            case 'sun': return "bg-day-sun";
            case 'mon': return "bg-day-mon";
            case 'tue': return "bg-day-tue";
            case 'wed': return "bg-day-wed";
            case 'thu': return "bg-day-thu";
            case 'fri': return "bg-day-fri";
            case 'sat': return "bg-day-sat";
            default: return "";
        }
    }

    //ok
    function GetGroupMasterUncut() {
        if (groupMasterLoaded) {
            return $.Deferred().resolve(GobalGroupMasterUncut).promise();
        }
        if (groupMasterRequest) {
            return groupMasterRequest;
        }

        groupMasterRequest = $.ajax({
            url: '/Budget/GetGroupMasterUncut',
            type: 'GET',
            dataType: 'json',
            cache: false
        }).then(function (res) {
            if (!Array.isArray(res)) {
                throw new Error('The group names response was not a list.');
            }
            GobalGroupMasterUncut = res;
            groupMasterLoaded = true;
            return res;
        }).fail(function (xhr, status, err) {
            console.error('GetGroupMasterUncut error:', err);
            GobalGroupMasterUncut = [];
        }).always(function () {
            groupMasterRequest = null;
        });

        return groupMasterRequest;
    }

    //not
    function GetGroupMasterNameById(id) {
        if (!GobalGroupMasterUncut || !GobalGroupMasterUncut.length) return '';
        var gid = parseInt(id, 10);
        if (isNaN(gid)) return '';
        var item = GobalGroupMasterUncut.find(function (g) { return parseInt(g.GroupId, 10) === gid; });
        return item ? (item.GroupName || '') : '';
    }

    //set current month & year
    //ok
    function setThisYearMonth() {
        const today = new Date();
        const year = today.getFullYear();
        const month = today.getMonth() + 1; // getMonth() returns 0–11

        $("#ddlYear").val(year);
        $("#ddlMonth").val(month);

        GetAllBudgetFromToWithGroup();//load data to grid
    }

    var globalSave = 1;
    //ok
    function selectToLast() {
        if (globalSave == 1) {
            var tbody = $("#gridTableBudget tbody");
            var rows = tbody.find("tr");

            if (rows.length === 0) {
                console.warn("No rows found in table");
                return;
            }

            // Get the last row
            var lastRow = rows.eq(rows.length - 1);

            // Scroll the container to show the last row
            var container = tbody.closest(".div-responsive");

            if (container.length) {
                // Scroll to the last row
                container.scrollTop(
                    lastRow.position().top + container.scrollTop() - container.height() + lastRow.outerHeight()
                );
            } else {
                // Fallback: if no specific container, scroll window
                $('html, body').animate({
                    scrollTop: lastRow.offset().top - ($(window).height() / 2)
                }, 500);
            }
            globalSave = 0
            console.log("Scrolled to last row");
        }
    }

    //ok
    function getTotalSum() {
        var total = 0;

        $('.amt-class').each(function () {
            // Get value (works for input fields or text elements)
            var val = $(this).val() || $(this).text();

            // Convert to number safely
            var num = parseFloat(val) || 0;

            total += num;
        });

        $('#spanTotal').text(Intl.NumberFormat('en-IN').format(total));
        globalTotal = total;
        getTotalSaveSum();
    }

    var globalTotal = 0;
    //ok
    function getTotalSaveSum() {
        var totalSave = 0;

        $('.amt-save').each(function () {
            // Get value (works for input fields or text elements)
            var val = $(this).val() || $(this).text();

            // Convert to number safely
            var num = parseFloat(val) || 0;

            totalSave += num;
        });
        $('#spanTotalSave').text(Intl.NumberFormat('en-IN').format(totalSave));

        var allTotal = parseFloat(globalTotal);

        var remainAmt = allTotal - totalSave;
        $('#spanTotalSpend').text(Intl.NumberFormat('en-IN').format(remainAmt));

    }

    for (var minute = 0; minute < 60; minute++) {
        $('#budgetMinuteInput').append($('<option>').val(String(minute).padStart(2, '0')).text(String(minute).padStart(2, '0')));
    }

    $(document).on('dblclick', '.budget-date-cell', function () {
        var cell = $(this);
        var rawDate = String(cell.data('spend-date') || '');
        var match = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
        if (!match) {
            alert('This budget row does not have a valid date.');
            return;
        }
        var hour24 = parseInt(match[4], 10);
        $('#budgetDateId').val(cell.data('id'));
        $('#budgetDateInput').val(match[1] + '-' + match[2] + '-' + match[3]);
        $('#budgetHourInput').val(String(hour24 % 12 || 12).padStart(2, '0'));
        $('#budgetMinuteInput').val(match[5]);
        $('#budgetAmPmInput').val(hour24 >= 12 ? 'PM' : 'AM');
        bootstrap.Modal.getOrCreateInstance(document.getElementById('budgetDateModal')).show();
    });

    $(document).on('dblclick', '.bank-name-placeholder', function () {
        var cell = $(this).closest('.bank-name-cell');
        $('#bankNameBudgetId').val(cell.data('id'));
        $('#bankNameInput').val(cell.find('.div-bank').text().trim());
        bootstrap.Modal.getOrCreateInstance(document.getElementById('bankNameModal')).show();
        $('#bankNameModal').one('shown.bs.modal', function () { $('#bankNameInput').trigger('focus').trigger('select'); });
    });

    $('#btnSaveBudgetDate').on('click', function () {
        var id = parseInt($('#budgetDateId').val(), 10) || 0;
        var date = $('#budgetDateInput').val();
        var hour = parseInt($('#budgetHourInput').val(), 10);
        var minute = parseInt($('#budgetMinuteInput').val(), 10);
        var hour24 = hour % 12 + ($('#budgetAmPmInput').val() === 'PM' ? 12 : 0);
        if (!id || !date) { alert('Select a date.'); return; }
        $.ajax({ url: '/UpdateDateTime/UpdateBudgetDate', type: 'POST', data: { id: id, spendDate: date + ' ' + String(hour24).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':00' }, dataType: 'json' })
            .done(function (res) {
                if (!res || !res.Success) { alert('Failed to update date and time.'); return; }
                bootstrap.Modal.getOrCreateInstance(document.getElementById('budgetDateModal')).hide();
                GetAllBudgetFromToWithGroup();
            }).fail(function () { alert('Failed to update date and time.'); });
    });

    $('#btnSaveBankName').on('click', function () {
        var id = parseInt($('#bankNameBudgetId').val(), 10) || 0;
        var bankName = $('#bankNameInput').val().trim();
        if (!id || !bankName) { alert('Enter a bank name.'); return; }
        $.ajax({ url: '/Budget/UpdateBankName', type: 'POST', data: { id: id, bankName: bankName }, dataType: 'json' })
            .done(function (res) {
                if (!res || !res.Success) { alert('Failed to save bank name.'); return; }
                bootstrap.Modal.getOrCreateInstance(document.getElementById('bankNameModal')).hide();
                GetAllBudgetFromToWithGroup();
            }).fail(function () { alert('Failed to save bank name.'); });
    });

    // Mobile/iPad: move G1–G4 + entry/search into Entry & Filters popup (laptop unchanged)
    (function setupBudgetGroupingMobileTools() {
        var compactQuery = window.matchMedia('(max-width: 1024px)');
        var $page = $('.budget-grouping-page');
        if (!$page.length) return;

        var $entryHost = $('#budgetGroupingEntryHost');
        var $filterHost = $('#budgetGroupingFilterHost');
        var $entryRow = $entryHost.children('.budget-grouping-entry-row');
        var $filterBar = $filterHost.children('.budget-grouping-filter-bar');
        var $headerFilters = $('#budgetGroupingHeaderFilters.budget-grouping-header-filters');
        if (!$headerFilters.length) {
            $headerFilters = $('li.budget-grouping-header-filters');
        }
        var $headerSlot = $('#budgetGroupingHeaderFiltersSlot');
        var $entrySlot = $('#budgetGroupingEntrySlot');
        var $filterSlot = $('#budgetGroupingFilterSlot');
        var $headerHome = $('<li id="budgetGroupingHeaderFiltersHome" class="d-none" aria-hidden="true"></li>');
        var toolsModalEl = document.getElementById('budgetGroupingMobileToolsModal');
        var toolsModal = toolsModalEl && window.bootstrap ? bootstrap.Modal.getOrCreateInstance(toolsModalEl) : null;
        var isCompactMounted = false;

        if ($headerFilters.length) {
            $headerFilters.after($headerHome);
        }

        function isCompact() {
            return compactQuery.matches;
        }

        function ensureFilterRowBreak() {
            if (!$headerFilters.length) return;
            $headerFilters.find('.budget-grouping-filter-row-break').remove();
            var $help = $headerFilters.find('#budgetGroupingHelpIcon');
            var $break = $('<span class="budget-grouping-filter-row-break" aria-hidden="true"></span>');
            if ($help.length) {
                $help.after($break);
            } else {
                $headerFilters.find('label[for="checkForAll"]').after($break);
            }
        }

        function mountCompact() {
            if (isCompactMounted) return;
            // G1–G4 (highlighted) go into Filters section of popup
            if ($headerFilters.length) {
                $headerSlot.append($headerFilters);
                $headerFilters.css({ display: 'flex', marginTop: '0' });
                ensureFilterRowBreak();
            }
            $entrySlot.append($entryRow);
            $filterSlot.append($filterBar);
            $('body').addClass('budget-grouping-compact-tools');
            isCompactMounted = true;
        }

        function unmountCompact() {
            if (!isCompactMounted) return;
            if (toolsModalEl && $(toolsModalEl).hasClass('show') && toolsModal) {
                toolsModal.hide();
            }
            if ($headerFilters.length) {
                $headerFilters.find('.budget-grouping-filter-row-break').remove();
            }
            $entryHost.append($entryRow);
            $filterHost.append($filterBar);
            if ($headerFilters.length && $headerHome.length) {
                $headerHome.before($headerFilters);
                $headerFilters.css({ display: '', marginTop: '9px' });
            }
            $('body').removeClass('budget-grouping-compact-tools');
            isCompactMounted = false;
        }

        function syncToolsLayout() {
            if (isCompact()) {
                mountCompact();
            } else {
                unmountCompact();
            }
        }

        $('#btnBudgetGroupingMobileTools').on('click', function () {
            mountCompact();
            if (toolsModal) {
                toolsModal.show();
            }
        });

        syncToolsLayout();
        if (compactQuery.addEventListener) {
            compactQuery.addEventListener('change', syncToolsLayout);
        } else if (compactQuery.addListener) {
            compactQuery.addListener(syncToolsLayout);
        }
        $(window).on('resize.budgetGroupingMobileTools', syncToolsLayout);
    })();

});