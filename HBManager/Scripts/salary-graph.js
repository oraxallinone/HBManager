$(document).ready(function () {
    var chartUrl = $("#salaryGraphConfig").data("chart-url");
    var chartsById = {};
    var chartDataById = {};
    var categoryCount = 0;
    var labelDefaultColor = "#6190E8";
    var labelTouchColor = "#e53935";
    var lastTouchKeyByChart = {};

    function formatInr(value) {
        var amount = Number(value);
        if (!Number.isFinite(amount)) return "0";
        return amount.toLocaleString("en-IN", {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        });
    }

    function chartWidth(rowCount) {
        return Math.max(720, rowCount * 46);
    }

    function normalChartHeight() {
        return 460;
    }

    function maximizedChartHeight() {
        return Math.max(520, window.innerHeight - 140);
    }

    function resizePanelChart($panel) {
        var chartId = $panel.data("chart-id");
        var chart = chartsById[chartId];
        if (!chart) return;

        var host = document.getElementById(chartId);
        if (!host) return;

        var isMaximized = $panel.hasClass("is-maximized");
        var height = isMaximized ? maximizedChartHeight() : normalChartHeight();
        host.style.width = chartWidth(categoryCount) + "px";
        host.style.minWidth = "100%";
        host.style.minHeight = height + "px";

        chart.updateOptions({
            chart: {
                height: height
            }
        }, false, true);
    }

    function closeMaximizedPanel() {
        var $open = $(".salary-graph-panel.is-maximized");
        if (!$open.length) return;

        var $placeholder = $(".salary-graph-panel-placeholder");
        $open.removeClass("is-maximized");
        $open.find(".salary-graph-maximize")
            .attr("title", "Maximize")
            .attr("aria-label", "Maximize " + $.trim($open.find(".salary-graph-heading").text()))
            .html('<i class="bi bi-arrows-fullscreen" aria-hidden="true"></i>');

        if ($placeholder.length) {
            $placeholder.replaceWith($open);
        }

        $("#salaryGraphMaximizeBackdrop").attr("hidden", true);
        $("body").removeClass("salary-graph-has-maximized");
        setTimeout(function () {
            resizePanelChart($open);
        }, 40);
    }

    function isQuaterlyFlag(row) {
        return row.IsQuaterly === true || row.IsQuaterly === 1 || row.IsQuaterly === "true";
    }

    function salaryMonthSortKey(label) {
        var match = String(label || "").match(/^(\d{2})([A-Za-z]{3})$/);
        if (!match) return 0;
        var months = {
            Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6,
            Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12
        };
        var year = 2000 + parseInt(match[1], 10);
        var month = months[match[2]] || 0;
        return year * 100 + month;
    }

    function buildBarChart(selector, categories, values, isQuaterlyFlags, normalColor, quaterlyColor) {
        var host = document.querySelector(selector);
        if (!host) return;

        host.style.width = chartWidth(categories.length) + "px";
        host.style.minWidth = "100%";

        var seriesData = values.map(function (value, index) {
            return {
                x: categories[index],
                y: value,
                fillColor: isQuaterlyFlags[index] ? quaterlyColor : normalColor
            };
        });

        var maxValue = 0;
        for (var i = 0; i < values.length; i++) {
            if (values[i] > maxValue) maxValue = values[i];
        }
        var yAxisMax = Math.max(10000, Math.ceil(maxValue / 10000) * 10000);
        var yTickAmount = Math.max(1, Math.round(yAxisMax / 10000));

        var options = {
            chart: {
                type: "bar",
                height: normalChartHeight(),
                width: "100%",
                toolbar: { show: false },
                animations: { enabled: true },
                background: "transparent",
                foreColor: "#6190E8",
                fontFamily: "Segoe UI, Calibri, Arial, sans-serif"
            },
            series: [{
                name: "Amount",
                data: seriesData
            }],
            plotOptions: {
                bar: {
                    horizontal: false,
                    borderRadius: 0,
                    columnWidth: "58%",
                    dataLabels: {
                        position: "center",
                        orientation: "vertical",
                        hideOverflowingLabels: false
                    }
                }
            },
            fill: {
                type: "solid",
                opacity: 1
            },
            stroke: {
                show: false
            },
            dataLabels: {
                enabled: true,
                textAnchor: "middle",
                formatter: function (value) {
                    return "₹" + formatInr(value);
                },
                style: {
                    fontSize: "10px",
                    fontWeight: 700,
                    colors: ["#ffffff"]
                },
                dropShadow: {
                    enabled: true,
                    top: 1,
                    left: 0,
                    blur: 2,
                    opacity: 0.35
                }
            },
            xaxis: {
                categories: categories,
                labels: {
                    rotate: -90,
                    rotateAlways: true,
                    hideOverlappingLabels: false,
                    trim: false,
                    style: {
                        colors: "#6190E8",
                        fontSize: "11px",
                        fontWeight: 700
                    }
                },
                axisBorder: { show: false },
                axisTicks: { show: false }
            },
            yaxis: {
                min: 0,
                max: yAxisMax,
                tickAmount: yTickAmount,
                forceNiceScale: false,
                labels: {
                    formatter: function (value) {
                        return formatInr(Math.round(value / 1000) * 1000);
                    },
                    style: {
                        colors: ["#6190E8"],
                        fontSize: "10px",
                        fontWeight: 600
                    }
                }
            },
            tooltip: {
                theme: "light",
                y: {
                    formatter: function (value) {
                        return "₹" + formatInr(value);
                    }
                }
            },
            legend: { show: false },
            grid: {
                borderColor: "#D1E6FA",
                strokeDashArray: 4,
                xaxis: { lines: { show: false } },
                yaxis: { lines: { show: true } },
                padding: {
                    bottom: 8
                }
            },
            noData: {
                text: "No salary data"
            }
        };

        var chart = new ApexCharts(host, options);
        chart.render();
        chartsById[host.id] = chart;
        chartDataById[host.id] = {
            values: values.slice(),
            categories: categories.slice()
        };
        lastTouchKeyByChart[host.id] = "";
    }

    function getCrosshairValue(chart, clientY) {
        var globals = chart.w.globals;
        var chartRect = chart.el.getBoundingClientRect();
        var plotTop = chartRect.top + globals.translateY;
        var plotY = clientY - plotTop;
        var minY = Number(globals.minY) || 0;
        var maxY = Number(globals.maxY) || 0;
        var gridHeight = Number(globals.gridHeight) || 1;

        if (plotY <= 0) return maxY;
        if (plotY >= gridHeight) return minY;
        return maxY - (plotY / gridHeight) * (maxY - minY);
    }

    function applyTouchedAxisLabels(chartId, threshold, force) {
        var chart = chartsById[chartId];
        var data = chartDataById[chartId];
        if (!chart || !data) return;

        var touchedFlags = data.values.map(function (value) {
            return Number(value) >= threshold;
        });
        var touchKey = touchedFlags.map(function (flag) { return flag ? "1" : "0"; }).join("");
        if (!force && lastTouchKeyByChart[chartId] === touchKey) return;
        lastTouchKeyByChart[chartId] = touchKey;

        var labelNodes = chart.el.querySelectorAll(".apexcharts-xaxis-label");
        for (var i = 0; i < labelNodes.length; i++) {
            var color = touchedFlags[i] ? labelTouchColor : labelDefaultColor;
            labelNodes[i].setAttribute("fill", color);
            var tspans = labelNodes[i].querySelectorAll("tspan");
            for (var t = 0; t < tspans.length; t++) {
                tspans[t].setAttribute("fill", color);
            }
        }
    }

    function resetAxisLabels(chartId) {
        var chart = chartsById[chartId];
        if (!chart) return;
        lastTouchKeyByChart[chartId] = "";
        var labelNodes = chart.el.querySelectorAll(".apexcharts-xaxis-label");
        for (var i = 0; i < labelNodes.length; i++) {
            labelNodes[i].setAttribute("fill", labelDefaultColor);
            var tspans = labelNodes[i].querySelectorAll("tspan");
            for (var t = 0; t < tspans.length; t++) {
                tspans[t].setAttribute("fill", labelDefaultColor);
            }
        }
    }

    function renderAll(rows) {
        // Newest first on the left (26Dec → … → 24Jul)
        var ordered = rows.slice().sort(function (a, b) {
            return salaryMonthSortKey(b.SalaryMonth) - salaryMonthSortKey(a.SalaryMonth);
        });
        var categories = ordered.map(function (r) { return r.SalaryMonth || ""; });
        categoryCount = categories.length;
        var quaterlyFlags = ordered.map(isQuaterlyFlag);
        var gross = ordered.map(function (r) { return Number(r.GrossSalary) || 0; });
        var expenses = ordered.map(function (r) { return Number(r.TotalExpenses) || 0; });
        var nonSaving = ordered.map(function (r) { return Number(r.NonSavingExpn) || 0; });
        var savings = ordered.map(function (r) { return Number(r.TotalSavings) || 0; });

        buildBarChart("#chartGrossSalary", categories, gross, quaterlyFlags, "#2F6FD6", "#4A3FD1");
        buildBarChart("#chartTotalExpenses", categories, expenses, quaterlyFlags, "#356FCB", "#4A3FD1");
        buildBarChart("#chartNonSavingExpn", categories, nonSaving, quaterlyFlags, "#1FA8B8", "#4A3FD1");
        buildBarChart("#chartTotalSavings", categories, savings, quaterlyFlags, "#6BA83A", "#4A3FD1");
    }

    function ensureCrosshair($wrap) {
        if (!$wrap.find(".salary-graph-crosshair").length) {
            $wrap.append('<div class="salary-graph-crosshair" aria-hidden="true"></div>');
        }
    }

    $(".salary-graph-chart-wrap").each(function () {
        ensureCrosshair($(this));
    });

    $(document).on("mousemove", ".salary-graph-chart-wrap", function (event) {
        var $wrap = $(this);
        ensureCrosshair($wrap);
        var $line = $wrap.find(".salary-graph-crosshair");
        var rect = this.getBoundingClientRect();
        var y = event.clientY - rect.top;
        var chartId = $wrap.closest(".salary-graph-panel").data("chart-id");
        var chart = chartsById[chartId];

        if (y < 0 || y > rect.height) {
            $line.hide();
            if (chartId) resetAxisLabels(chartId);
            return;
        }

        $line.css({
            top: y + "px",
            width: Math.max(this.scrollWidth, this.clientWidth) + "px",
            display: "block"
        });

        if (chart) {
            var globals = chart.w.globals;
            var chartRect = chart.el.getBoundingClientRect();
            var plotTop = chartRect.top + globals.translateY;
            var plotBottom = plotTop + globals.gridHeight;
            if (event.clientY < plotTop || event.clientY > plotBottom) {
                resetAxisLabels(chartId);
            } else {
                var threshold = getCrosshairValue(chart, event.clientY);
                applyTouchedAxisLabels(chartId, threshold, false);
            }
        }
    });

    $(document).on("mouseleave", ".salary-graph-chart-wrap", function () {
        var $wrap = $(this);
        $wrap.find(".salary-graph-crosshair").hide();
        var chartId = $wrap.closest(".salary-graph-panel").data("chart-id");
        if (chartId) resetAxisLabels(chartId);
    });

    $(document).on("click", ".salary-graph-minimize", function () {
        var $panel = $(this).closest(".salary-graph-panel");
        if ($panel.hasClass("is-maximized")) {
            closeMaximizedPanel();
        }

        var minimized = $panel.toggleClass("is-minimized").hasClass("is-minimized");
        $(this)
            .attr("title", minimized ? "Restore" : "Minimize")
            .attr("aria-label", (minimized ? "Restore " : "Minimize ") + $.trim($panel.find(".salary-graph-heading").text()))
            .html(minimized
                ? '<i class="bi bi-plus-lg" aria-hidden="true"></i>'
                : '<i class="bi bi-dash-lg" aria-hidden="true"></i>');

        if (!minimized) {
            resizePanelChart($panel);
        }
    });

    $(document).on("click", ".salary-graph-maximize", function () {
        var $panel = $(this).closest(".salary-graph-panel");
        var title = $.trim($panel.find(".salary-graph-heading").text());

        if ($panel.hasClass("is-maximized")) {
            closeMaximizedPanel();
            return;
        }

        closeMaximizedPanel();
        $panel.removeClass("is-minimized");
        $panel.find(".salary-graph-minimize")
            .attr("title", "Minimize")
            .html('<i class="bi bi-dash-lg" aria-hidden="true"></i>');

        var $placeholder = $("<div class='salary-graph-panel-placeholder'></div>");
        $panel.after($placeholder);
        $panel.addClass("is-maximized").appendTo("body");

        $(this)
            .attr("title", "Restore")
            .attr("aria-label", "Restore " + title)
            .html('<i class="bi bi-fullscreen-exit" aria-hidden="true"></i>');
        $("#salaryGraphMaximizeBackdrop").removeAttr("hidden");
        $("body").addClass("salary-graph-has-maximized");
        setTimeout(function () {
            resizePanelChart($panel);
        }, 40);
    });

    $("#salaryGraphMaximizeBackdrop").on("click", function () {
        closeMaximizedPanel();
    });

    $(document).on("keydown", function (event) {
        if (event.key === "Escape") {
            closeMaximizedPanel();
        }
    });

    $(window).on("resize", function () {
        var $open = $(".salary-graph-panel.is-maximized");
        if ($open.length) {
            resizePanelChart($open);
        }
    });

    $.ajax({
        url: chartUrl,
        type: "GET",
        success: function (res) {
            renderAll(Array.isArray(res) ? res : []);
        },
        error: function () {
            $("#salaryGraphScroll").html(
                '<div class="p-4 text-danger">Could not load salary graph data.</div>'
            );
        }
    });
});
