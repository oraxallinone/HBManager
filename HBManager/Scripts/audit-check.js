$(document).ready(function () {
    let crntMonthSalary = 0;
    var categorySalary = { need: 0, save: 0, want: 0 };

    // global container for uncut group list (name requested)
    var GobalGroupMasterUncut = [];
    var groupDropdownsLoaded = false;
    var groupDropdownRequest = null;
    var groupMasterLoaded = false;
    var groupMasterRequest = null;
    var auditCheckLoadId = 0;
    var auditCheckRequest = null;

    var screenWidth = window.screen.width;
    console.log(screenWidth);
    $(".div-responsive").css("height", "67vh");

    // Load both group sources before the first salary and budget requests.
    $.when(bindGet4Group(), GetGroupMasterUncut())
        .done(setThisYearMonth)
        .fail(function () {
            $('#budgetLoader').hide();
            alert("Could not load group values. Please refresh the page and try again.");
        });

    $("#lnkMaximize").click(function () {
        $(".div-responsive").css("height", "72vh");
    });

    $("#lnkMinimize").click(function () {
        $(".div-responsive").css("height", "67vh");
    });

    $("#btnSaveBudget").click(function () {
        if (validateBudget()) {
            InsertBudget();
        }
    });

    $("#ddlMonth, #ddlYear").on('change', function () {
        GetSalaryByMonthYear();
    });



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

        if (amount.trim() === "" || isNaN(amount) || parseFloat(amount) <= 0) {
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

    function InsertBudget() {
        let obj = {
            Year: parseInt($("#ddlYear").val()),
            Month: parseInt($("#ddlMonth").val()),
            SpendDate: $("#txtDate").val(),
            Amount: parseFloat($("#txtAmt").val()),
            Details: $("#txtDetails").val(),
            G1: $("#searchDDlG1").val() === "" ? null : $("#searchDDlG1").val(),
            G2: $("#searchDDlG2").val() === "" ? null : $("#searchDDlG2").val(),
            G3: $("#searchDDlG3").val() === "" ? null : $("#searchDDlG3").val(),
            G4: $("#searchDDlG4").val() === "" ? null : $("#searchDDlG4").val()
        };
        $.ajax({
            url: "/Budget/InsertBudget",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(obj),
            dataType: "json",
            success: function (rowIffected) {
                if (rowIffected > 0) {
                    showMessage(rowiffected);
                    fnClearAmtDetails();
                } else {
                    alert("Error: Failed to insert budget record");
                }
            },
            error: function (xhr, status, error) {
                alert("Error occurred: " + error);
                console.log(xhr.responseText);
            }
        });
    }

    function fnClearAmtDetails() {
        $("#txtAmt").val("");
        $("#txtDetails").val("");
    }

    function showMessage(msg) {
        var msg = $('<div id="tempMessage">complete ' + msg + '</div>');
        // Style it like an alert popup
        msg.css({
            position: 'fixed',
            top: '12%',
            right: '43%',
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

    function bindGet4Group() {
        if (groupDropdownsLoaded) {
            return $.Deferred().resolve().promise();
        }
        if (groupDropdownRequest) {
            return groupDropdownRequest;
        }

        groupDropdownRequest = loadGroupData('/Budget/Get4Group').then(function (res) {
            if (!res || !Array.isArray(res.G1Groups) || !Array.isArray(res.G2Groups) ||
                !Array.isArray(res.G3Groups) || !Array.isArray(res.G4Groups)) {
                throw new Error('The group dropdown response is incomplete.');
            }

            // ensure selects exist
            var $g1 = $('#searchDDlG1'), $g2 = $('#searchDDlG2'), $g3 = $('#searchDDlG3'), $g4 = $('#searchDDlG4');

            // reset with default options
            $g1.empty().append('<option value="0">-- G1 --</option>');
            $g2.empty().append('<option value="0">-- G2 --</option>');
            $g3.empty().append('<option value="0">-- G3 --</option>');
            $g4.empty().append('<option value="0">-- G4 --</option>');

            if (res.G1Groups && res.G1Groups.length) {
                $.each(res.G1Groups, function (i, item) {
                    $g1.append($('<option>').val(item.GroupId).text(item.GroupName));
                });
            }
            if (res.G2Groups && res.G2Groups.length) {
                $.each(res.G2Groups, function (i, item) {
                    $g2.append($('<option>').val(item.GroupId).text(item.GroupName));
                });
            }
            if (res.G3Groups && res.G3Groups.length) {
                $.each(res.G3Groups, function (i, item) {
                    $g3.append($('<option>').val(item.GroupId).text(item.GroupName));
                });
            }
            if (res.G4Groups && res.G4Groups.length) {
                $.each(res.G4Groups, function (i, item) {
                    $g4.append($('<option>').val(item.GroupId).text(item.GroupName));
                });
            }
            groupDropdownsLoaded = true;
            return res;
        });
        groupDropdownRequest.fail(function (xhr, status, err) {
            console.error('bindGet4Group error:', err || status);
        }).always(function () {
            groupDropdownRequest = null;
        });
        return groupDropdownRequest;
    }

    function bindData() {
        if (!groupDropdownsLoaded || !groupMasterLoaded) {
            $.when(bindGet4Group(), GetGroupMasterUncut())
                .done(bindData)
                .fail(function () {
                    $('#budgetLoader').hide();
                    alert("Could not load group values. Please try again.");
                });
            return;
        }

        var year = parseInt($("#ddlYear").val(), 10) || 0;
        var month = parseInt($("#ddlMonth").val(), 10) || 0;

        var g1 = parseInt($("#searchDDlG1").val(), 10) || 0;
        var g2 = parseInt($("#searchDDlG2").val(), 10) || 0;
        var g3 = parseInt($("#searchDDlG3").val(), 10) || 0;
        var g4 = parseInt($("#searchDDlG4").val(), 10) || 0;
        var isAll = false;


        if (year === 0 || month === 0) {
            alert("Please select Year and Month");
            return;
        }
        var auditLoadId = ++auditCheckLoadId;
        if (auditCheckRequest) {
            auditCheckRequest.abort();
            auditCheckRequest = null;
        }
        $("#gridTableBudget tbody .audit-check-row").remove();

        $('#budgetLoader').show();

        // Load budgets + MonthIn amounts together (same source BudgetVerification uses for M IN)
        var budgetRequest = $.ajax({
            url: '/Budget/GetAllBudgetFromToWithGroup',
            type: 'GET',
            data: { year: year, month: month, g1: g1, g2: g2, g3: g3, g4: g4, isAll: isAll },
            dataType: 'json',
            cache: false
        });
        var monthInRequest = $.ajax({
            url: '/Budget/GetMonthInAmountsByYearMonth',
            type: 'GET',
            data: { year: year, month: month },
            dataType: 'json',
            cache: false
        });

        $.when(budgetRequest, monthInRequest).done(function (budgetResult, monthInResult) {
            var res = budgetResult[0];
            var monthInList = monthInResult[0];
            var amountInByBudgetId = {};

            $.each(monthInList || [], function (_, row) {
                var referenceId = row.ReferenceId != null ? row.ReferenceId : row.referenceId;
                var amountInValue = row.AmountIn != null ? row.AmountIn : row.amountIn;
                if (referenceId == null || amountInValue == null || amountInValue === '') {
                    return;
                }
                amountInByBudgetId[String(referenceId)] = parseFloat(amountInValue);
            });

            renderAuditBudgetRows(res, amountInByBudgetId, year, month, auditLoadId);
        }).fail(function (xhr, status, err) {
            if (status === 'abort') {
                return;
            }
            console.error('AuditCheck load error:', err);
            $('#budgetLoader').hide();
            alert('Failed to load data.');
        });
    }

    function parseIncomingAmountFromDetails(detailsText) {
        // e.g. "7.39/- Rewards, Cashback earned <=="
        var match = String(detailsText || '').match(/(-?\d+(?:\.\d+)?)\s*\/\s*-/);
        if (!match) {
            return NaN;
        }
        return parseFloat(match[1]);
    }

    function resolveRowAmount(item, detailsText, isIncoming, amountInByBudgetId) {
        var parsedAmount = parseFloat(item.Amount);
        if (!Number.isFinite(parsedAmount)) {
            parsedAmount = 0;
        }

        if (!isIncoming) {
            return parsedAmount;
        }

        // 1) Map from tblMonthIn.ReferenceId = Budget.Id (same join as verification M IN)
        var mapped = amountInByBudgetId[String(item.Id)];
        if (Number.isFinite(mapped)) {
            return mapped;
        }

        // 2) AmountIn already on budget payload (server join)
        var payloadAmountIn = item.AmountIn != null ? item.AmountIn : item.amountIn;
        var fromPayload = parseFloat(payloadAmountIn);
        if (Number.isFinite(fromPayload)) {
            return fromPayload;
        }

        // 3) Fallback: parse leading amount from Details ("7.39/- ... <==")
        var fromDetails = parseIncomingAmountFromDetails(detailsText);
        if (Number.isFinite(fromDetails)) {
            return fromDetails;
        }

        return parsedAmount;
    }

    function renderAuditBudgetRows(res, amountInByBudgetId, year, month, auditLoadId) {
        $("#gridTableBudget tbody").empty();

        if (!res || !res.length) {
            $("#gridTableBudget tbody").html('<tr class="budget-no-records-row"><td colspan="10" style="text-align:center;">No records found</td></tr>');
            updateCategorySummary({ need: 0, save: 0, want: 0 });
            $('#budgetLoader').hide();
            loadBudgetUpdateAuditRows(year, month, auditLoadId);
            return;
        }

        var html = "";
        var idx = 1;
        // Match BudgetVerification Sal. Outstanding idea:
        // start from salary, then - spends / + month-in credits / - with negative Amt adds back
        var runningBalance = parseFloat(crntMonthSalary) || 0;
        var netOut = 0;
        var categorySpending = { need: 0, save: 0, want: 0 };

        $.each(res, function (i, item) {
            var detailsText = item.Details || "";
            var isIncoming = detailsText.indexOf("<==") !== -1;
            var amount = resolveRowAmount(item, detailsText, isIncoming, amountInByBudgetId || {});

            // Special case: "-" column with negative Amt (e.g. -2) → add |Amt|
            var isNegativeAmtCredit = !isIncoming && amount < 0;
            if (isIncoming || isNegativeAmtCredit) {
                var creditAmount = Math.abs(amount);
                runningBalance += creditAmount;
                netOut -= creditAmount;
            } else {
                runningBalance -= amount;
                netOut += amount;
                var category = getBudgetCategory(item.G2);
                if (category) {
                    categorySpending[category] += amount;
                }
            }

            var spendDate = ToDateAndDay(item.SpendDateText || item.SpendDate);
            var dayClassMain = ToDayExtraction(spendDate);
            html += "<tr class='no-css id-" + item.Id + "' id='" + item.Id + "'>";

            html += "<td class='bg-main-day-" + dayClassMain + " budget-date-cell' data-id='" + item.Id + "' data-spend-date='" + (item.SpendDateText || item.SpendDate || "") + "' title='Double-click to update date and time'>" + spendDate + "</td>";

            html += "<td class='" + getDayClass(dayClassMain) + " budget-sign-cell'>" +
                (isIncoming
                    ? "<span class='budget-sign budget-sign-plus'>+</span>"
                    : "<span class='budget-sign budget-sign-minus'>-</span>") +
                "</td>";

            if (isIncoming) {
                html += "<td class='" + getDayClass(dayClassMain) + " budget-amt-in-cell' style='text-align:right;'><span class='budget-amt-in'>" +
                    Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount) +
                    "</span></td>";
                html += "<td class='" + getDayClass(dayClassMain) + " budget-details-in' style='padding-left: 15px;'>" + escapeHtml(detailsText) + "</td>";
            } else {
                html += "<td class='" + getDayClass(dayClassMain) + "' style='text-align:right;'>" + item.Amount + "</td>";
                html += "<td class='" + getDayClass(dayClassMain) + "' style='padding-left: 15px;'>" + escapeHtml(detailsText) + "</td>";
            }

            html += "<td class='" + getDayClass(dayClassMain) + "'>  <span class='txt-remain'> " + Intl.NumberFormat('en-IN').format(runningBalance) + "</span> </td>";

            html += "<td class='" + getDayClass(dayClassMain) + " bank-name-cell' data-id='" + item.Id + "'>" + (item.BankName ? "<div class='div-bank'>" + escapeHtml(item.BankName) + "</div>" : "<span class='bank-name-placeholder' title='Double-click to add bank'>-</span>") + "</td>";

            html += "<td class='" + getDayClass(dayClassMain) + "'>" + (item.G1 ? "<div class='div-g1-c" + item.G1 + "' >" + escapeHtml(extractNameById(item.G1) || "") + "</div>" : "") + "</td>";
            html += "<td class='" + getDayClass(dayClassMain) + "'>" + (item.G2 ? "<div class='div-g2-c" + item.G2 + "' >" + escapeHtml(extractNameById(item.G2) || "") + "</div>" : "") + "</td>";
            html += "<td class='" + getDayClass(dayClassMain) + "'>" + (item.G3 ? "<div class='div-g3' >" + escapeHtml(extractNameById(item.G3) || "") + "</div>" : "") + "</td>";
            html += "<td class='" + getDayClass(dayClassMain) + "'>" + (item.G4 ? "<div class='div-g4-c" + item.G4 + "' >" + escapeHtml(extractNameById(item.G4) || "") + "</div>" : "") + "</td>";

            html += "</tr>";
            idx++;
        });

        $("#gridTableBudget tbody").html(html);

        const remainItems = document.querySelectorAll(".txt-remain");
        if (remainItems.length) {
            remainItems[remainItems.length - 1].style.fontWeight = "900";
        }

        $('#tdSpending').html(Intl.NumberFormat('en-IN').format(netOut));
        $('#tdRemain').html(Intl.NumberFormat('en-IN').format(runningBalance));
        updateCategorySummary(categorySpending);
        $('#budgetLoader').hide();
        loadBudgetUpdateAuditRows(year, month, auditLoadId);
    }

    //31 Oct 2025 (Fri)
    function ToDateAndDay(jsonDate) {
        if (!jsonDate) return "";

        // Extract ticks from /Date(1762626600000)/
        var databaseDate = jsonDate.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
        var date;
        if (databaseDate) {
            date = new Date(Date.UTC(parseInt(databaseDate[1], 10), parseInt(databaseDate[2], 10) - 1, parseInt(databaseDate[3], 10), parseInt(databaseDate[4], 10), parseInt(databaseDate[5], 10), parseInt(databaseDate[6] || '0', 10)));
        } else {
            var ticks = parseInt(jsonDate.replace(/\/Date\((\d+)\)\//, "$1"));
            date = new Date(ticks);
        }

        var options = {
            timeZone: databaseDate ? 'UTC' : 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        };
        var parts = new Intl.DateTimeFormat('en-IN', options).formatToParts(date);
        var getPart = function (type) { return parts.find(function (part) { return part.type === type; }).value; };
        return `${getPart('day')} ${getPart('month')} ${getPart('year')} (${getPart('weekday')}) ${getPart('hour')}:${getPart('minute')} ${getPart('dayPeriod').toUpperCase()}`;
    }

    //set current month & year, then load that month's salary + budget rows
    function setThisYearMonth() {
        const today = new Date();
        const year = today.getFullYear();
        const month = today.getMonth() + 1; // getMonth() returns 0–11

        $("#ddlYear").val(String(year));
        $("#ddlMonth").val(String(month));
        if (typeof window.updateMonthOptions === 'function') {
            window.updateMonthOptions();
        }

        GetSalaryByMonthYear();
    }

    function setSalaryDisplay(amount) {
        var salaryAmount = parseFloat(amount);
        if (!Number.isFinite(salaryAmount)) {
            salaryAmount = 0;
        }
        crntMonthSalary = salaryAmount;
        $('#tdSalary')
            .text(Intl.NumberFormat('en-IN').format(salaryAmount))
            .attr('title', salaryAmount);
    }

    //get salary details for selected month/year (page load + dropdown change)
    function GetSalaryByMonthYear() {
        var yearName = parseInt($("#ddlYear").val(), 10) || 0;
        var monthName = parseInt($("#ddlMonth").val(), 10) || 0;
        if (yearName == 0 || monthName == 0) {
            setSalaryDisplay(0);
            return false;
        }

        setSalaryDisplay(0);

        // Prefer same salary source as BudgetVerification / BudgetUpdate:
        // tblMonthIn row where DetailsIn = "Salary Amount"
        var verificationSalaryRequest = $.ajax({
            url: '/Budget/GetBudgetVerificationData',
            type: 'GET',
            data: { year: yearName, month: monthName },
            dataType: 'json',
            cache: false
        });
        var salaryMasterRequest = $.ajax({
            url: '/Salary/GetSalaryByMonthYear',
            type: 'GET',
            data: { monthName: monthName, yearName: yearName },
            dataType: 'json',
            cache: false
        });

        $.when(verificationSalaryRequest, salaryMasterRequest).done(function (verificationResult, salaryMasterResult) {
            var verification = verificationResult[0] || {};
            var inList = verification.InList || verification.inList || [];
            var salaryIn = null;
            $.each(inList, function (_, item) {
                var detailsIn = String(item.DetailsIn != null ? item.DetailsIn : item.detailsIn || '');
                if (detailsIn.toLowerCase() === 'salary amount') {
                    salaryIn = item;
                    return false;
                }
            });

            var list = Array.isArray(salaryMasterResult[0])
                ? salaryMasterResult[0]
                : (salaryMasterResult[0] ? [salaryMasterResult[0]] : []);
            var salaryMaster = list.length ? list[0] : null;

            var rawAmount = 0;
            if (salaryIn) {
                rawAmount = salaryIn.AmountIn != null ? salaryIn.AmountIn : salaryIn.amountIn;
            } else if (salaryMaster) {
                rawAmount = salaryMaster.SalaryAmount != null
                    ? salaryMaster.SalaryAmount
                    : salaryMaster.salaryAmount;
            }

            setSalaryDisplay(rawAmount);

            categorySalary.need = salaryMaster ? (parseFloat(salaryMaster.Need50 != null ? salaryMaster.Need50 : salaryMaster.need50) || 0) : 0;
            categorySalary.save = salaryMaster ? (parseFloat(salaryMaster.Save20 != null ? salaryMaster.Save20 : salaryMaster.save20) || 0) : 0;
            categorySalary.want = salaryMaster ? (parseFloat(salaryMaster.Want30 != null ? salaryMaster.Want30 : salaryMaster.want30) || 0) : 0;

            $('#tdNeedSalary').text(Intl.NumberFormat('en-IN').format(categorySalary.need)).attr('title', categorySalary.need);
            $('#tdSaveSalary').text(Intl.NumberFormat('en-IN').format(categorySalary.save)).attr('title', categorySalary.save);
            $('#tdWantSalary').text(Intl.NumberFormat('en-IN').format(categorySalary.want)).attr('title', categorySalary.want);

            bindData();
        }).fail(function (xhr, status, err) {
            console.error('GetSalaryByMonthYear / verification salary:', err);
            setSalaryDisplay(0);
            alert('Failed to load salary for the selected month.');
        });
    }

    //date to small day sun
    function ToDayExtraction(dateString) {
        if (!dateString) return "";

        // Find the part inside parentheses ( )
        var match = dateString.match(/\((.*?)\)/);

        if (match && match[1]) {
            return match[1].toLowerCase();  // return in lowercase
        }

        return "";
    }

    function getBudgetCategory(groupId) {
        var groupName = extractNameById(groupId).toLowerCase();
        if (groupName.indexOf('need') !== -1) return 'need';
        if (groupName.indexOf('save') !== -1 || groupName.indexOf('saving') !== -1) return 'save';
        if (groupName.indexOf('want') !== -1) return 'want';
        return null;
    }

    function updateCategorySummary(categorySpending) {
        var format = function (value) {
            return Intl.NumberFormat('en-IN').format(value || 0);
        };

        $('#tdNeedSpending').text(format(categorySpending.need));
        $('#tdNeedRemain').text(format(categorySalary.need - categorySpending.need));
        $('#tdSaveSpending').text(format(categorySpending.save));
        $('#tdSaveRemain').text(format(categorySalary.save - categorySpending.save));
        $('#tdWantSpending').text(format(categorySpending.want));
        $('#tdWantRemain').text(format(categorySalary.want - categorySpending.want));
    }

    function loadBudgetUpdateAuditRows(year, month, loadId) {
        if (loadId !== auditCheckLoadId ||
            Number($("#ddlYear").val()) !== year ||
            Number($("#ddlMonth").val()) !== month) {
            return;
        }

        var request = $.ajax({
            url: '/BudgetUpdate/GetByMonth',
            type: 'GET',
            data: { year: year, month: month },
            dataType: 'json'
        });
        auditCheckRequest = request;

        request.done(function (result) {
            if (loadId !== auditCheckLoadId ||
                Number($("#ddlYear").val()) !== year ||
                Number($("#ddlMonth").val()) !== month) {
                return;
            }
            if (!result || !result.success || !Array.isArray(result.entries)) {
                console.error('BudgetUpdate returned an invalid audit response:', result);
                alert('Could not load BudgetUpdate audit data. Please refresh the page and try again.');
                return;
            }

            var monthBeginning = Number(result.monthBeginning);
            var currentMonthSalary = Number(result.currentMonthSalary);
            if (!Number.isFinite(monthBeginning) || !Number.isFinite(currentMonthSalary)) {
                console.error('BudgetUpdate returned invalid month totals:', result);
                alert('Could not load BudgetUpdate audit totals. Please refresh the page and try again.');
                return;
            }

            var entries = [];
            var invalidEntry = false;
            $.each(result.entries, function (index, entry) {
                var timestamp = parseAuditDateTime(entry.dateTime);
                var values = Array.isArray(entry.values) ? entry.values.map(Number) : [];
                if (!Number.isFinite(timestamp) || values.length !== 6 ||
                    values.some(function (value) { return !Number.isFinite(value); })) {
                    invalidEntry = true;
                    return false;
                }

                var total = values.reduce(function (sum, value) { return sum + value; }, 0);
                var totalOut = Number((monthBeginning - total).toFixed(2));
                entries.push({
                    id: Number(entry.id),
                    dateTime: entry.dateTime,
                    timestamp: timestamp,
                    sourceIndex: index,
                    totalOut: totalOut,
                    totalRemain: Number((currentMonthSalary - totalOut).toFixed(2))
                });
            });

            if (invalidEntry) {
                console.error('BudgetUpdate returned an invalid audit entry:', result.entries);
                alert('Could not load a BudgetUpdate audit entry. Please refresh the page and try again.');
                return;
            }

            var $tbody = $("#gridTableBudget tbody");
            var $baseRows = $tbody.children("tr.no-css");
            var budgetRows = $baseRows.map(function () {
                return {
                    element: this,
                    timestamp: parseAuditDateTime($(this).find(".budget-date-cell").attr("data-spend-date"))
                };
            }).get();
            budgetRows = budgetRows.filter(function (row) {
                return Number.isFinite(row.timestamp);
            });

            if (entries.length) {
                $tbody.children(".budget-no-records-row").remove();
            }

            entries.sort(function (left, right) {
                return right.timestamp - left.timestamp || right.sourceIndex - left.sourceIndex;
            });
            $.each(entries, function (_, entry) {
                var nextBudgetRow = null;
                var nextBudgetTime = Number.POSITIVE_INFINITY;
                $.each(budgetRows, function (_, row) {
                    if (row.timestamp > entry.timestamp && row.timestamp < nextBudgetTime) {
                        nextBudgetRow = row;
                        nextBudgetTime = row.timestamp;
                    }
                });

                var $auditRow = createBudgetUpdateAuditRow(entry);
                if (nextBudgetRow) {
                    $(nextBudgetRow.element).before($auditRow);
                } else if ($baseRows.length) {
                    $($baseRows[$baseRows.length - 1]).after($auditRow);
                } else {
                    $tbody.append($auditRow);
                }
            });

            // After BudgetUpdate checkpoints are placed, resync # column:
            // ledger runs from salary; at each BudgetUpdate row compare vs bank remain,
            // then continue following rows from that verified remain.
            resyncAuditCheckRunningBalance();
        }).fail(function (xhr, status, error) {
            if (status !== 'abort' && loadId === auditCheckLoadId &&
                Number($("#ddlYear").val()) === year &&
                Number($("#ddlMonth").val()) === month) {
                console.error('Could not load BudgetUpdate audit data:', error || status);
                alert('Could not load BudgetUpdate audit data. Please refresh the page and try again.');
            }
        }).always(function () {
            if (auditCheckRequest === request) {
                auditCheckRequest = null;
            }
        });
    }

    function parseAuditDateTime(value) {
        var match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(String(value || ""));
        if (!match) {
            return NaN;
        }

        var milliseconds = Number((match[7] || "0").padEnd(3, "0"));
        return Date.UTC(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3]),
            Number(match[4]),
            Number(match[5]),
            Number(match[6] || 0),
            milliseconds
        );
    }

    function createBudgetUpdateAuditRow(entry) {
        var formattedDate = ToDateAndDay(entry.dateTime);
        var amountFormat = new Intl.NumberFormat("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
        var $row = $("<tr>").addClass("audit-check-row")
            .attr("data-budget-update-id", entry.id)
            .attr("data-total-out", entry.totalOut)
            .attr("data-total-remain", entry.totalRemain);

        $("<td>").addClass("audit-check-date")
            .text(formattedDate)
            .appendTo($row);
        $("<td>").appendTo($row);
        $("<td>").addClass("audit-check-value audit-check-total-out")
            .attr("title", "BudgetUpdate total out (MonthBeginning - bank total)")
            .text(amountFormat.format(entry.totalOut))
            .appendTo($row);
        $("<td>").addClass("audit-check-description")
            .text("BudgetUpdate totals")
            .appendTo($row);
        $("<td>").addClass("audit-check-value audit-check-total-remain")
            .attr("title", "BudgetUpdate remain (Salary - total out)")
            .text(amountFormat.format(entry.totalRemain))
            .appendTo($row);
        for (var j = 0; j < 5; j++) {
            $("<td>").appendTo($row);
        }

        return $row;
    }

    // Why compare failed before:
    // - Budget rows #: salary +/- each Amt (ledger)
    // - BudgetUpdate rows #: Salary - (MonthBeginning - bankSum) (bank snapshot)
    // Different formulas → different #. After each BudgetUpdate checkpoint,
    // sync following ledger rows from that verified remain so compare aligns.
    function resyncAuditCheckRunningBalance() {
        var amountFormat = new Intl.NumberFormat("en-IN", {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        });
        var runningBalance = parseFloat(crntMonthSalary) || 0;
        var $rows = $("#gridTableBudget tbody tr");

        $rows.each(function () {
            var $row = $(this);

            if ($row.hasClass("budget-no-records-row")) {
                return;
            }

            if ($row.hasClass("audit-check-row")) {
                var bankRemain = parseFloat($row.attr("data-total-remain"));
                if (!Number.isFinite(bankRemain)) {
                    bankRemain = parseFloat(String($row.find(".audit-check-total-remain").text()).replace(/,/g, ""));
                }
                var ledgerBeforeCheckpoint = runningBalance;
                var diff = Number.isFinite(bankRemain)
                    ? Number((bankRemain - ledgerBeforeCheckpoint).toFixed(2))
                    : 0;
                var diffText = (diff > 0 ? "+" : "") + amountFormat.format(diff);

                $row.find(".audit-check-description").empty()
                    .append($("<span>").addClass("audit-check-totals-label").text("BudgetUpdate totals"))
                    .append($("<span>").addClass("audit-check-totals-sep").text("|"))
                    .append($("<span>").addClass("audit-check-totals-part")
                        .text("ledger " + amountFormat.format(ledgerBeforeCheckpoint)))
                    .append($("<span>").addClass("audit-check-totals-sep").text("|"))
                    .append($("<span>").addClass("audit-check-totals-part")
                        .text("diff " + diffText));
                $row.find(".audit-check-total-remain")
                    .attr("title", "Bank remain. Ledger before checkpoint: " +
                        amountFormat.format(ledgerBeforeCheckpoint) + ", diff: " + diffText)
                    .text(amountFormat.format(bankRemain));

                // Sync next budget rows from verified BudgetUpdate remain
                if (Number.isFinite(bankRemain)) {
                    runningBalance = bankRemain;
                }
                return;
            }

            if (!$row.hasClass("no-css")) {
                return;
            }

            var sign = $.trim($row.find(".budget-sign").text());
            var isPlus = sign === "+";
            var amountText = $.trim($row.find("td").eq(2).text()).replace(/,/g, "");
            var amount = parseFloat(amountText);
            if (!Number.isFinite(amount)) {
                amount = 0;
            }

            if (isPlus || amount < 0) {
                runningBalance += Math.abs(amount);
            } else {
                runningBalance -= amount;
            }

            $row.find(".txt-remain").text(" " + amountFormat.format(runningBalance) + " ");
        });

        $('#tdRemain').html(amountFormat.format(runningBalance));
    }

    $(document).on('dblclick', '.bank-name-placeholder', function () {
        var $cell = $(this).closest('.bank-name-cell');
        $('#bankNameBudgetId').val($cell.data('id'));
        $('#bankNameInput').val($cell.find('.div-bank').text().trim());
        bootstrap.Modal.getOrCreateInstance(document.getElementById('bankNameModal')).show();
        $('#bankNameModal').one('shown.bs.modal', function () {
            $('#bankNameInput').trigger('focus').trigger('select');
        });
    });

    for (var minute = 0; minute < 60; minute++) {
        $('#budgetMinuteInput').append($('<option>').val(minute).text(String(minute).padStart(2, '0')));
    }

    $(document).on('dblclick', '.budget-date-cell', function () {
        var rawDate = String($(this).data('spend-date') || '');
        var match = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
        if (!match) {
            alert('This budget row does not have a valid date.');
            return;
        }

        var hour24 = parseInt(match[4], 10);
        $('#budgetDateId').val($(this).data('id'));
        $('#budgetDateInput').val(match[1] + '-' + match[2] + '-' + match[3]);
        $('#budgetHourInput').val(String(hour24 % 12 || 12).padStart(2, '0'));
        $('#budgetMinuteInput').val(match[5]);
        $('#budgetAmPmInput').val(hour24 >= 12 ? 'PM' : 'AM');
        bootstrap.Modal.getOrCreateInstance(document.getElementById('budgetDateModal')).show();
    });

    $('#btnSaveBudgetDate').click(function () {
        var id = parseInt($('#budgetDateId').val(), 10) || 0;
        var date = $('#budgetDateInput').val();
        var hour = parseInt($('#budgetHourInput').val(), 10);
        var minute = parseInt($('#budgetMinuteInput').val(), 10);
        var hour24 = hour % 12 + ($('#budgetAmPmInput').val() === 'PM' ? 12 : 0);
        if (!id || !date) {
            alert('Select a date.');
            return;
        }

        $.ajax({
            url: '/UpdateDateTime/UpdateBudgetDate',
            type: 'POST',
            data: { id: id, spendDate: date + ' ' + String(hour24).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':00' },
            dataType: 'json',
            success: function (res) {
                if (!res || !res.Success) {
                    alert('Failed to update date and time.');
                    return;
                }
                bootstrap.Modal.getOrCreateInstance(document.getElementById('budgetDateModal')).hide();
                bindData();
            },
            error: function () { alert('Failed to update date and time.'); }
        });
    });

    $('#btnSaveBankName').click(function () {
        var id = parseInt($('#bankNameBudgetId').val(), 10) || 0;
        var bankName = $('#bankNameInput').val().trim();
        if (!id || !bankName) {
            alert('Enter a bank name.');
            return;
        }

        $.ajax({
            url: '/Budget/UpdateBankName',
            type: 'POST',
            data: { id: id, bankName: bankName },
            dataType: 'json',
            success: function (res) {
                if (!res || !res.Success) {
                    alert('Failed to save bank name.');
                    return;
                }
                bootstrap.Modal.getOrCreateInstance(document.getElementById('bankNameModal')).hide();
                bindData();
            },
            error: function () { alert('Failed to save bank name.'); }
        });
    });

    $(document).on('click', '#gridTableBudget tbody tr.no-css', function () {
        $('#gridTableBudget tbody tr.no-css').removeClass('dynamic-bg-tr');
        $(this).addClass('dynamic-bg-tr');
    });

    function escapeHtml(value) {
        return $('<div>').text(value == null ? '' : value).html();
    }

    //convert day to class bg-day-sun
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

    //load all the group to global array 
    function loadGroupData(url, retriesRemaining) {
        retriesRemaining = retriesRemaining == null ? 2 : retriesRemaining;

        return $.ajax({
            url: url,
            type: 'GET',
            dataType: 'json',
            cache: false
        }).then(null, function (xhr, status, err) {
            if (retriesRemaining <= 0) {
                return $.Deferred().reject(xhr, status, err).promise();
            }

            return $.Deferred(function (deferred) {
                setTimeout(function () {
                    loadGroupData(url, retriesRemaining - 1)
                        .done(deferred.resolve)
                        .fail(deferred.reject);
                }, 400);
            }).promise();
        });
    }

    function GetGroupMasterUncut() {
        if (groupMasterLoaded) {
            return $.Deferred().resolve(GobalGroupMasterUncut).promise();
        }
        if (groupMasterRequest) {
            return groupMasterRequest;
        }

        groupMasterRequest = loadGroupData('/Budget/GetGroupMasterUncut').then(function (res) {
            if (!Array.isArray(res)) {
                throw new Error('The group name response was not a list.');
            }
            GobalGroupMasterUncut = res;
            groupMasterLoaded = true;
            return res;
        });
        groupMasterRequest.fail(function (xhr, status, err) {
            console.error('GetGroupMasterUncut error:', err || status);
            GobalGroupMasterUncut = [];
        }).always(function () {
            groupMasterRequest = null;
        });
        return groupMasterRequest;
    }

    //id to group name convert
    function extractNameById(groupId) {
        if (!groupId) return "";

        var id = parseInt(groupId, 10);
        var item = GobalGroupMasterUncut.find(x => parseInt(x.GroupId, 10) === id);
        return item ? item.GroupName : "";
    }

    //var tooltipValue = $('#tdSalary').attr('title');
});