(function ($) {
    'use strict';

    var config = {};
    var lastQuery = '';
    var selected = null;
    var selectedInterval = '1d';
    var candleChart = null;
    var volumeChart = null;
    var searchInFlight = false;
    var candlesInFlight = false;

    function readConfig() {
        var el = document.getElementById('stockConfig');
        if (!el) {
            return {};
        }

        return {
            searchUrl: el.getAttribute('data-search-url'),
            listingUrl: el.getAttribute('data-listing-url'),
            detailsUrl: el.getAttribute('data-details-url'),
            candlesUrl: el.getAttribute('data-candles-url'),
            fundamentalsUrl: el.getAttribute('data-fundamentals-url'),
            providerUrl: el.getAttribute('data-provider-url')
        };
    }

    function setStatus(message) {
        $('#stockStatus').text(message || '');
    }

    function setChartStatus(message) {
        $('#chartStatus').text(message || '');
    }

    function showError(message, retryHandler) {
        $('#stockErrorText').text(message || 'Something went wrong.');
        $('#stockError').prop('hidden', false);
        $('#btnStockRetry').off('click').on('click', function () {
            if (typeof retryHandler === 'function') {
                retryHandler();
            }
        });
    }

    function clearError() {
        $('#stockError').prop('hidden', true);
        $('#stockErrorText').text('');
    }

    function formatNumber(value, digits) {
        if (value === null || value === undefined || value === '') {
            return '—';
        }

        var n = Number(value);
        if (isNaN(n)) {
            return '—';
        }

        return n.toLocaleString('en-IN', {
            minimumFractionDigits: digits || 0,
            maximumFractionDigits: digits === 0 ? 0 : (digits || 2)
        });
    }

    function formatCompactInr(value) {
        if (value === null || value === undefined || value === '') {
            return '—';
        }

        var n = Number(value);
        if (isNaN(n)) {
            return '—';
        }

        var abs = Math.abs(n);
        var sign = n < 0 ? '-' : '';
        if (abs >= 1e7) {
            return sign + '₹' + (abs / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' Cr';
        }
        if (abs >= 1e5) {
            return sign + '₹' + (abs / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' L';
        }
        return sign + '₹' + abs.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    }

    function formatPercentRatio(value) {
        if (value === null || value === undefined || value === '') {
            return '—';
        }

        var n = Number(value);
        if (isNaN(n)) {
            return '—';
        }

        // Yahoo ratios are usually 0.18 for 18%
        if (Math.abs(n) <= 5) {
            n = n * 100;
        }

        return n.toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '%';
    }

    function pick(obj) {
        if (!obj) {
            return null;
        }
        for (var i = 1; i < arguments.length; i++) {
            var key = arguments[i];
            if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
                return obj[key];
            }
        }
        return null;
    }

    function metricItem(label, value) {
        if (value === null || value === undefined || value === '' || value === '—') {
            return '';
        }
        return '<div class="stock-fund-item"><span class="label">' + escapeHtml(label) +
            '</span><span class="value">' + escapeHtml(value) + '</span></div>';
    }

    function sectionHtml(title, itemsHtml, extraHtml) {
        if ((!itemsHtml || !itemsHtml.trim()) && (!extraHtml || !extraHtml.trim())) {
            return '';
        }
        return '<section class="stock-fund-section"><h4>' + escapeHtml(title) + '</h4>' +
            (itemsHtml ? '<div class="stock-fund-grid">' + itemsHtml + '</div>' : '') +
            (extraHtml || '') +
            '</section>';
    }

    function defaultDateRange(interval) {
        var to = new Date();
        var from = new Date();
        if (interval === '1w') {
            from.setFullYear(from.getFullYear() - 2);
        } else if (interval === '1mo') {
            from.setFullYear(from.getFullYear() - 5);
        } else {
            from.setMonth(from.getMonth() - 6);
        }

        function iso(d) {
            return d.toISOString().slice(0, 10);
        }

        return { from: iso(from), to: iso(to) };
    }

    function loadProviderStatus() {
        if (!config.providerUrl) {
            return;
        }

        $.getJSON(config.providerUrl)
            .done(function (resp) {
                if (!resp || !resp.success || !resp.data) {
                    $('#providerBadge').text('Provider status unavailable');
                    return;
                }

                var d = resp.data;
                var parts = [];
                parts.push('Search: ' + (d.SearchProvider || d.searchProvider || 'Yahoo'));
                parts.push('Candles: ' + (d.CandleProvider || d.candleProvider || 'TejHQ'));
                if (d.CandleTradingDate || d.candleTradingDate) {
                    parts.push('EOD as of ' + (d.CandleTradingDate || d.candleTradingDate));
                }
                $('#providerBadge').text(parts.join(' · '));
            })
            .fail(function () {
                $('#providerBadge').text('Provider status unavailable');
            });
    }

    function exchangeLines(item) {
        var lines = [];
        var nse = item.Exchanges ? item.Exchanges.NSE : (item.exchanges ? item.exchanges.NSE : null);
        var bse = item.Exchanges ? item.Exchanges.BSE : (item.exchanges ? item.exchanges.BSE : null);

        if (nse && (nse.Listed || nse.listed)) {
            lines.push('<li>NSE: ' + escapeHtml(nse.Symbol || nse.symbol || item.Id || item.id) +
                (nse.ListedName || nse.listedName ? ' — ' + escapeHtml(nse.ListedName || nse.listedName) : '') + '</li>');
        } else {
            lines.push('<li>NSE: Not confirmed</li>');
        }

        if (bse && (bse.Listed || bse.listed)) {
            lines.push('<li>BSE: ' + escapeHtml(bse.Symbol || bse.symbol || item.Id || item.id) +
                (bse.ListedName || bse.listedName ? ' — ' + escapeHtml(bse.ListedName || bse.listedName) : '') + '</li>');
        } else {
            lines.push('<li>BSE: Not confirmed</li>');
        }

        return lines.join('');
    }

    function exchangeButtons(item) {
        var id = item.Id || item.id;
        var nse = item.Exchanges ? item.Exchanges.NSE : (item.exchanges ? item.exchanges.NSE : null);
        var bse = item.Exchanges ? item.Exchanges.BSE : (item.exchanges ? item.exchanges.BSE : null);
        var html = '';

        if (nse && (nse.Listed || nse.listed)) {
            html += '<button type="button" class="stock-exchange-btn" data-id="' + escapeAttr(id) +
                '" data-exchange="NSE" data-name="' + escapeAttr(item.CompanyName || item.companyName || id) + '">View NSE</button>';
        }

        if (bse && (bse.Listed || bse.listed)) {
            html += '<button type="button" class="stock-exchange-btn" data-id="' + escapeAttr(id) +
                '" data-exchange="BSE" data-name="' + escapeAttr(item.CompanyName || item.companyName || id) + '">View BSE</button>';
        }

        if (!html) {
            html = '<span class="stock-empty">No confirmed exchange action</span>';
        }

        return html;
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escapeAttr(value) {
        return escapeHtml(value).replace(/`/g, '&#96;');
    }

    function setEmptyStateVisible(visible) {
        var el = document.getElementById('stockEmptyState');
        if (!el) {
            return;
        }
        el.hidden = !visible;
    }

    function renderResults(payload) {
        var results = (payload && (payload.Results || payload.results)) || [];
        var $root = $('#stockResults').empty();
        setEmptyStateVisible(false);

        if (!results.length) {
            $root.html('<p class="stock-empty">No matching stock found</p>');
            return;
        }

        results.forEach(function (item) {
            var row = $(
                '<article class="stock-result-row">' +
                    '<div>' +
                        '<p class="stock-result-name">' + escapeHtml(item.CompanyName || item.companyName || item.Id || item.id) + '</p>' +
                        '<p class="stock-result-id">' + escapeHtml(item.Id || item.id) + '</p>' +
                    '</div>' +
                    '<div>' +
                        '<p class="stock-listing-status">' + escapeHtml(item.ListingStatus || item.listingStatus || '') + '</p>' +
                        '<ul class="stock-exchange-lines">' + exchangeLines(item) + '</ul>' +
                    '</div>' +
                    '<div class="stock-exchange-actions">' + exchangeButtons(item) + '</div>' +
                '</article>'
            );
            $root.append(row);
        });
    }

    function searchStocks(query) {
        var q = (query || '').trim();
        if (!q) {
            showError('Enter a company name or stock symbol.', function () {
                $('#stockQuery').focus();
            });
            return;
        }

        if (searchInFlight) {
            setStatus('Searching…');
            return;
        }

        lastQuery = q;
        clearError();
        setEmptyStateVisible(false);
        searchInFlight = true;
        setStatus('Searching… Checking NSE and BSE listings…');
        $('#btnStockSearch').prop('disabled', true);

        $.getJSON(config.searchUrl, { q: q })
            .done(function (resp) {
                if (!resp || resp.success === false) {
                    showError((resp && resp.message) || 'Stock data provider is temporarily unavailable.', function () {
                        searchStocks(lastQuery);
                    });
                    setStatus('');
                    return;
                }

                setStatus(resp.message || ((resp.data && (resp.data.Results || resp.data.results) || []).length + ' result(s)'));
                renderResults(resp.data || {});
            })
            .fail(function (xhr) {
                var message = 'Stock data provider is temporarily unavailable.';
                if (xhr && xhr.status === 429) {
                    message = 'Too many requests. Please try again later.';
                }
                showError(message, function () {
                    searchStocks(lastQuery);
                });
                setStatus('');
            })
            .always(function () {
                searchInFlight = false;
                $('#btnStockSearch').prop('disabled', false);
            });
    }

    function destroyCharts() {
        if (candleChart) {
            candleChart.destroy();
            candleChart = null;
        }
        if (volumeChart) {
            volumeChart.destroy();
            volumeChart = null;
        }
        $('#stockChartContainer').empty();
        $('#stockVolumeContainer').empty();
    }

    function toneClass(value) {
        var n = Number(value);
        if (value === null || value === undefined || value === '' || isNaN(n) || n === 0) {
            return '';
        }
        return n > 0 ? 'is-gain' : 'is-loss';
    }

    function formatSigned(value, digits) {
        if (value === null || value === undefined || value === '') {
            return '—';
        }
        var n = Number(value);
        if (isNaN(n)) {
            return '—';
        }
        var core = formatNumber(Math.abs(n), digits);
        if (n > 0) {
            return '+' + core;
        }
        if (n < 0) {
            return '-' + core;
        }
        return core;
    }

    function formatChangePercent(value) {
        if (value === null || value === undefined || value === '') {
            return '—';
        }
        var n = Number(value);
        if (isNaN(n)) {
            return '—';
        }
        // Downstox sends 0.71 for 0.71%; Yahoo ratios may be 0.0071
        if (Math.abs(n) > 0 && Math.abs(n) < 0.2) {
            n = n * 100;
        }
        return formatSigned(n, 2) + '%';
    }

    function renderSummary(details) {
        if (!details) {
            $('#detailSummary').empty();
            return;
        }

        var change = details.Change != null ? details.Change : details.change;
        var changePct = details.ChangePercent != null ? details.ChangePercent : details.changePercent;
        var latest = details.LatestPrice != null ? details.LatestPrice : details.latestPrice;

        var fields = [
            { label: 'Latest', value: formatNumber(latest, 2), cls: 'is-hero' },
            { label: 'Change', value: formatSigned(change, 2), cls: toneClass(change) },
            { label: 'Change %', value: formatChangePercent(changePct), cls: toneClass(changePct) },
            { label: 'Open', value: formatNumber(details.Open != null ? details.Open : details.open, 2) },
            { label: 'High', value: formatNumber(details.High != null ? details.High : details.high, 2) },
            { label: 'Low', value: formatNumber(details.Low != null ? details.Low : details.low, 2) },
            { label: 'Close', value: formatNumber(details.Close != null ? details.Close : details.close, 2) },
            { label: 'Volume', value: formatNumber(details.Volume != null ? details.Volume : details.volume, 0) },
            { label: 'Prev Close', value: formatNumber(details.PreviousClose != null ? details.PreviousClose : details.previousClose, 2) },
            { label: 'Currency', value: details.Currency || details.currency || 'INR' }
        ];

        var html = fields.map(function (f) {
            return '<div class="stock-summary-item ' + (f.cls || '') + '"><span class="label">' + escapeHtml(f.label) +
                '</span><span class="value">' + escapeHtml(f.value) + '</span></div>';
        }).join('');

        $('#detailSummary').html(html);

        var ts = details.DataTimestamp || details.dataTimestamp || '';
        if (ts) {
            var parsed = new Date(ts);
            $('#detailTimestamp').text(isNaN(parsed.getTime()) ? ts : parsed.toLocaleString('en-IN'));
        } else {
            $('#detailTimestamp').text('');
        }
    }

    function mergeSummaryFromCandle(details, candlePayload) {
        var candles = (candlePayload && (candlePayload.Candles || candlePayload.candles)) || [];
        if (!candles.length) {
            return details || {};
        }
        var last = candles[candles.length - 1];
        var prev = candles.length > 1 ? candles[candles.length - 2] : null;
        var close = Number(last.Close != null ? last.Close : last.close);
        var open = Number(last.Open != null ? last.Open : last.open);
        var high = Number(last.High != null ? last.High : last.high);
        var low = Number(last.Low != null ? last.Low : last.low);
        var volume = last.Volume != null ? last.Volume : last.volume;
        var prevClose = prev ? Number(prev.Close != null ? prev.Close : prev.close) : null;
        var merged = details ? $.extend({}, details) : {};

        if (merged.LatestPrice == null && merged.latestPrice == null && !isNaN(close)) {
            merged.LatestPrice = close;
        }
        if (merged.Close == null && merged.close == null && !isNaN(close)) {
            merged.Close = close;
        }
        if (merged.Open == null && merged.open == null && !isNaN(open)) {
            merged.Open = open;
        }
        if (merged.High == null && merged.high == null && !isNaN(high)) {
            merged.High = high;
        }
        if (merged.Low == null && merged.low == null && !isNaN(low)) {
            merged.Low = low;
        }
        if ((merged.Volume == null && merged.volume == null) && volume != null) {
            merged.Volume = volume;
        }
        if ((merged.PreviousClose == null && merged.previousClose == null) && prevClose != null && !isNaN(prevClose)) {
            merged.PreviousClose = prevClose;
        }
        if ((merged.Change == null && merged.change == null) && prevClose != null && !isNaN(close) && !isNaN(prevClose)) {
            merged.Change = close - prevClose;
            merged.ChangePercent = prevClose !== 0 ? ((close - prevClose) / prevClose) * 100 : null;
        }
        if (!merged.Currency && !merged.currency) {
            merged.Currency = 'INR';
        }
        return merged;
    }

    function renderCandles(payload) {
        destroyCharts();
        var candles = (payload && (payload.Candles || payload.candles)) || [];
        if (!candles.length) {
            $('#stockChartContainer').html('<div class="stock-empty">No historical candle data available for this range</div>');
            setChartStatus('');
            return;
        }

        var seriesData = candles.map(function (c) {
            return {
                x: new Date(c.Timestamp || c.timestamp).getTime(),
                y: [
                    Number(c.Open || c.open),
                    Number(c.High || c.high),
                    Number(c.Low || c.low),
                    Number(c.Close || c.close)
                ]
            };
        });

        var volumeData = candles.map(function (c) {
            var vol = c.Volume != null ? c.Volume : c.volume;
            return {
                x: new Date(c.Timestamp || c.timestamp).getTime(),
                y: vol == null ? null : Number(vol)
            };
        }).filter(function (p) {
            return p.y !== null && !isNaN(p.y);
        });

        candleChart = new ApexCharts(document.querySelector('#stockChartContainer'), {
            chart: {
                type: 'candlestick',
                height: 430,
                background: 'transparent',
                toolbar: { show: true },
                animations: { enabled: true, speed: 450, dynamicAnimation: { enabled: true } },
                fontFamily: 'Manrope, Segoe UI, sans-serif'
            },
            series: [{ name: 'OHLC', data: seriesData }],
            plotOptions: {
                candlestick: {
                    colors: { upward: '#0f7a4c', downward: '#b42318' },
                    wick: { useFillColor: true }
                }
            },
            grid: {
                borderColor: '#e6edf4',
                strokeDashArray: 3
            },
            xaxis: {
                type: 'datetime',
                labels: { style: { colors: '#5b7085', fontWeight: 600 } }
            },
            yaxis: {
                tooltip: { enabled: true },
                labels: {
                    style: { colors: '#5b7085', fontWeight: 600 },
                    formatter: function (val) {
                        return formatNumber(val, 2);
                    }
                }
            },
            tooltip: {
                shared: true,
                custom: function (ctx) {
                    var seriesIndex = ctx.seriesIndex;
                    var dataPointIndex = ctx.dataPointIndex;
                    var w = ctx.w;
                    var ohlc = w.globals.initialSeries[seriesIndex].data[dataPointIndex];
                    if (!ohlc) {
                        return '';
                    }
                    var candle = candles[dataPointIndex] || {};
                    var vol = candle.Volume != null ? candle.Volume : candle.volume;
                    return '<div style="padding:10px 12px;font-family:Manrope,Segoe UI,sans-serif">' +
                        '<div style="font-weight:800;margin-bottom:6px">' + new Date(ohlc.x).toLocaleDateString('en-IN') + '</div>' +
                        '<div>Open: ' + formatNumber(ohlc.y[0], 2) + '</div>' +
                        '<div>High: ' + formatNumber(ohlc.y[1], 2) + '</div>' +
                        '<div>Low: ' + formatNumber(ohlc.y[2], 2) + '</div>' +
                        '<div>Close: ' + formatNumber(ohlc.y[3], 2) + '</div>' +
                        (vol == null ? '' : '<div>Volume: ' + formatNumber(vol, 0) + '</div>') +
                        '</div>';
                }
            }
        });
        candleChart.render();

        if (volumeData.length) {
            volumeChart = new ApexCharts(document.querySelector('#stockVolumeContainer'), {
                chart: {
                    type: 'bar',
                    height: 150,
                    background: 'transparent',
                    toolbar: { show: false },
                    animations: { enabled: true, speed: 400 },
                    fontFamily: 'Manrope, Segoe UI, sans-serif'
                },
                series: [{ name: 'Volume', data: volumeData }],
                colors: ['#0f766e'],
                grid: { borderColor: '#e6edf4', strokeDashArray: 3 },
                xaxis: { type: 'datetime', labels: { show: false } },
                yaxis: {
                    labels: {
                        style: { colors: '#5b7085', fontWeight: 600 },
                        formatter: function (val) {
                            return formatNumber(val, 0);
                        }
                    }
                },
                dataLabels: { enabled: false },
                plotOptions: {
                    bar: { columnWidth: '62%', borderRadius: 2 }
                }
            });
            volumeChart.render();
        } else {
            $('#stockVolumeContainer').html('<div class="stock-empty">Volume unavailable for this series</div>');
        }
    }

    function loadDetailsAndChart() {
        if (!selected) {
            return;
        }

        var range = {
            from: $('#candleFrom').val(),
            to: $('#candleTo').val()
        };

        if (!range.from || !range.to) {
            range = defaultDateRange(selectedInterval);
            $('#candleFrom').val(range.from);
            $('#candleTo').val(range.to);
        }

        setChartStatus('Loading stock details…');
        clearError();

        $.getJSON(config.detailsUrl, {
            stockId: selected.id,
            exchange: selected.exchange
        }).done(function (resp) {
            if (!resp || !resp.success) {
                showError((resp && resp.message) || 'Unable to load stock details.', loadDetailsAndChart);
                setChartStatus('');
                return;
            }

            var details = resp.data || {};
            window.__stockLastDetails = details;
            $('#detailCompanyName').text(details.CompanyName || details.companyName || selected.name);
            $('#detailExchange').text(details.Exchange || details.exchange || selected.exchange);
            $('#detailSymbol').text(details.Symbol || details.symbol || selected.id);
            renderSummary(details);
            loadCandles(range);
        }).fail(function () {
            window.__stockLastDetails = null;
            showError('Stock data provider is temporarily unavailable.', loadDetailsAndChart);
            setChartStatus('');
            // Still attempt candles so the page is useful even if quote snapshot fails.
            loadCandles(range);
        });
    }

    function loadCandles(range) {
        if (!selected || candlesInFlight) {
            return;
        }

        candlesInFlight = true;
        setChartStatus('Loading candlestick data…');

        $.getJSON(config.candlesUrl, {
            stockId: selected.id,
            exchange: selected.exchange,
            interval: selectedInterval,
            from: range.from,
            to: range.to
        }).done(function (resp) {
            if (!resp || resp.success === false) {
                showError((resp && resp.message) || 'Unable to load candle data.', function () {
                    loadCandles(range);
                });
                setChartStatus('');
                destroyCharts();
                return;
            }

            var data = resp.data || {};
            $('#chartMeta').text([
                (data.CompanyName || data.companyName || selected.name),
                (data.Symbol || data.symbol || selected.id),
                (data.Exchange || data.exchange || selected.exchange),
                'Interval ' + (data.Interval || data.interval || selectedInterval),
                'Provider: ' + (data.Provider || data.provider || '—'),
                (data.Freshness || data.freshness || '')
            ].filter(Boolean).join(' · '));

            if (resp.message) {
                setChartStatus(resp.message);
            } else {
                setChartStatus('');
            }

            renderCandles(data);
            if (window.__stockLastDetails) {
                renderSummary(mergeSummaryFromCandle(window.__stockLastDetails, data));
            } else {
                renderSummary(mergeSummaryFromCandle({}, data));
            }
            loadFundamentals();
        }).fail(function (xhr) {
            var message = 'Stock data provider is temporarily unavailable.';
            if (xhr && xhr.status === 429) {
                message = 'Too many requests. Please try again later.';
            }
            showError(message, function () {
                loadCandles(range);
            });
            setChartStatus('');
            destroyCharts();
        }).always(function () {
            candlesInFlight = false;
        });
    }

    function clearFundamentals() {
        $('#fundamentalsContent').empty();
        $('#fundamentalsStatus').text('');
        $('#fundamentalsError').prop('hidden', true);
        $('#fundamentalsErrorText').text('');
    }

    function showFundamentalsError(message) {
        $('#fundamentalsErrorText').text(message || 'Unable to load company research data.');
        $('#fundamentalsError').prop('hidden', false);
        $('#btnFundamentalsRetry').off('click').on('click', function () {
            loadFundamentals();
        });
    }

    function renderFundamentals(data) {
        if (!data) {
            $('#fundamentalsContent').html('<p class="stock-empty">No company research data available.</p>');
            return;
        }

        var profile = data.Profile || data.profile || {};
        var valuation = data.Valuation || data.valuation || {};
        var profitability = data.Profitability || data.profitability || {};
        var growth = data.Growth || data.growth || {};
        var health = data.FinancialHealth || data.financialHealth || {};
        var dividends = data.Dividends || data.dividends || {};
        var trading = data.Trading || data.trading || {};
        var analyst = data.Analyst || data.analyst || {};
        var actions = data.CorporateActions || data.corporateActions || [];

        var indices = data.Indices || data.indices || [];
        var peers = data.Peers || data.peers || [];

        var profileMeta = [];
        if (pick(profile, 'Sector', 'sector')) {
            profileMeta.push('<span><strong>Sector:</strong> ' + escapeHtml(pick(profile, 'Sector', 'sector')) + '</span>');
        }
        if (pick(profile, 'Industry', 'industry')) {
            profileMeta.push('<span><strong>Industry:</strong> ' + escapeHtml(pick(profile, 'Industry', 'industry')) + '</span>');
        }
        if (pick(profile, 'Country', 'country')) {
            profileMeta.push('<span><strong>Country:</strong> ' + escapeHtml(pick(profile, 'Country', 'country')) + '</span>');
        }
        if (pick(profile, 'City', 'city')) {
            profileMeta.push('<span><strong>City:</strong> ' + escapeHtml(pick(profile, 'City', 'city')) + '</span>');
        }
        if (pick(profile, 'FullTimeEmployees', 'fullTimeEmployees')) {
            profileMeta.push('<span><strong>Employees:</strong> ' + escapeHtml(formatNumber(pick(profile, 'FullTimeEmployees', 'fullTimeEmployees'), 0)) + '</span>');
        }
        if (pick(profile, 'Website', 'website')) {
            var site = pick(profile, 'Website', 'website');
            profileMeta.push('<span><strong>Website:</strong> <a href="' + escapeAttr(site) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(site) + '</a></span>');
        }
        if (indices && indices.length) {
            profileMeta.push('<span><strong>Indices:</strong> ' + escapeHtml(indices.join(', ')) + '</span>');
        }

        var summary = pick(profile, 'BusinessSummary', 'businessSummary');
        var profileHtml = sectionHtml(
            'Company overview',
            '',
            (profileMeta.length ? '<div class="stock-fund-profile-meta">' + profileMeta.join('') + '</div>' : '') +
            (summary ? '<p class="stock-fund-summary">' + escapeHtml(summary) + '</p>' : '')
        );

        var snapshotHtml = sectionHtml('Price snapshot', [
            metricItem('Last Price', formatNumber(pick(data, 'LastPrice', 'lastPrice'), 2)),
            metricItem('Previous Close', formatNumber(pick(data, 'PreviousClose', 'previousClose'), 2)),
            metricItem('Change %', formatPercentRatio(pick(data, 'ChangePercent', 'changePercent')))
        ].join(''));

        var valuationHtml = sectionHtml('Valuation', [
            metricItem('Market Cap', formatCompactInr(pick(valuation, 'MarketCap', 'marketCap'))),
            metricItem('Enterprise Value', formatCompactInr(pick(valuation, 'EnterpriseValue', 'enterpriseValue'))),
            metricItem('Trailing P/E', formatNumber(pick(valuation, 'TrailingPE', 'trailingPE'), 2)),
            metricItem('Forward P/E', formatNumber(pick(valuation, 'ForwardPE', 'forwardPE'), 2)),
            metricItem('PEG Ratio', formatNumber(pick(valuation, 'PegRatio', 'pegRatio'), 2)),
            metricItem('Price / Book', formatNumber(pick(valuation, 'PriceToBook', 'priceToBook'), 2)),
            metricItem('Price / Sales', formatNumber(pick(valuation, 'PriceToSales', 'priceToSales'), 2)),
            metricItem('EV / Revenue', formatNumber(pick(valuation, 'EnterpriseToRevenue', 'enterpriseToRevenue'), 2)),
            metricItem('EV / EBITDA', formatNumber(pick(valuation, 'EnterpriseToEbitda', 'enterpriseToEbitda'), 2)),
            metricItem('Book Value / Share', formatNumber(pick(valuation, 'BookValue', 'bookValue'), 2)),
            metricItem('Trailing EPS', formatNumber(pick(valuation, 'TrailingEps', 'trailingEps'), 2)),
            metricItem('Forward EPS', formatNumber(pick(valuation, 'ForwardEps', 'forwardEps'), 2))
        ].join(''));

        var profitabilityHtml = sectionHtml('Profitability & quality', [
            metricItem('Profit Margin', formatPercentRatio(pick(profitability, 'ProfitMargins', 'profitMargins'))),
            metricItem('Operating Margin', formatPercentRatio(pick(profitability, 'OperatingMargins', 'operatingMargins'))),
            metricItem('Gross Margin', formatPercentRatio(pick(profitability, 'GrossMargins', 'grossMargins'))),
            metricItem('ROE', formatPercentRatio(pick(profitability, 'ReturnOnEquity', 'returnOnEquity'))),
            metricItem('ROCE', formatPercentRatio(pick(profitability, 'ReturnOnCapitalEmployed', 'returnOnCapitalEmployed'))),
            metricItem('ROA', formatPercentRatio(pick(profitability, 'ReturnOnAssets', 'returnOnAssets'))),
            metricItem('F-Score', formatNumber(pick(profitability, 'QualityScore', 'qualityScore'), 0)),
            metricItem('EBITDA', formatCompactInr(pick(profitability, 'Ebitda', 'ebitda'))),
            metricItem('Net Income', formatCompactInr(pick(profitability, 'NetIncomeToCommon', 'netIncomeToCommon')))
        ].join(''));

        var growthHtml = sectionHtml('Growth', [
            metricItem('Revenue Growth', formatPercentRatio(pick(growth, 'RevenueGrowth', 'revenueGrowth'))),
            metricItem('Earnings Growth', formatPercentRatio(pick(growth, 'EarningsGrowth', 'earningsGrowth'))),
            metricItem('Quarterly Earnings Growth', formatPercentRatio(pick(growth, 'EarningsQuarterlyGrowth', 'earningsQuarterlyGrowth'))),
            metricItem('Revenue / Share', formatNumber(pick(growth, 'RevenuePerShare', 'revenuePerShare'), 2)),
            metricItem('Total Revenue', formatCompactInr(pick(growth, 'TotalRevenue', 'totalRevenue')))
        ].join(''));

        var healthHtml = sectionHtml('Financial health', [
            metricItem('Total Cash', formatCompactInr(pick(health, 'TotalCash', 'totalCash'))),
            metricItem('Total Debt', formatCompactInr(pick(health, 'TotalDebt', 'totalDebt'))),
            metricItem('Debt / Equity', formatNumber(pick(health, 'DebtToEquity', 'debtToEquity'), 2)),
            metricItem('Current Ratio', formatNumber(pick(health, 'CurrentRatio', 'currentRatio'), 2)),
            metricItem('Quick Ratio', formatNumber(pick(health, 'QuickRatio', 'quickRatio'), 2)),
            metricItem('Free Cash Flow', formatCompactInr(pick(health, 'FreeCashflow', 'freeCashflow'))),
            metricItem('Operating Cash Flow', formatCompactInr(pick(health, 'OperatingCashflow', 'operatingCashflow'))),
            metricItem('Cash / Share', formatNumber(pick(health, 'TotalCashPerShare', 'totalCashPerShare'), 2))
        ].join(''));

        var dividendHtml = sectionHtml('Dividends', [
            metricItem('Dividend Rate', formatNumber(pick(dividends, 'DividendRate', 'dividendRate'), 2)),
            metricItem('Dividend Yield', formatPercentRatio(pick(dividends, 'DividendYield', 'dividendYield'))),
            metricItem('Payout Ratio', formatPercentRatio(pick(dividends, 'PayoutRatio', 'payoutRatio'))),
            metricItem('5Y Avg Yield', (function () {
                var v = pick(dividends, 'FiveYearAvgDividendYield', 'fiveYearAvgDividendYield');
                return v == null ? '—' : formatNumber(v, 2) + '%';
            }())),
            metricItem('Ex-Dividend Date', pick(dividends, 'ExDividendDate', 'exDividendDate'))
        ].join(''));

        var tradingHtml = sectionHtml('Trading range & ownership', [
            metricItem('52W Low', formatNumber(pick(trading, 'FiftyTwoWeekLow', 'fiftyTwoWeekLow'), 2)),
            metricItem('52W High', formatNumber(pick(trading, 'FiftyTwoWeekHigh', 'fiftyTwoWeekHigh'), 2)),
            metricItem('50D Average', formatNumber(pick(trading, 'FiftyDayAverage', 'fiftyDayAverage'), 2)),
            metricItem('200D Average', formatNumber(pick(trading, 'TwoHundredDayAverage', 'twoHundredDayAverage'), 2)),
            metricItem('Beta', formatNumber(pick(trading, 'Beta', 'beta'), 2)),
            metricItem('Avg Volume', formatNumber(pick(trading, 'AverageVolume', 'averageVolume'), 0)),
            metricItem('10D Avg Volume', formatNumber(pick(trading, 'AverageVolume10Day', 'averageVolume10Day'), 0)),
            metricItem('Shares Outstanding', formatNumber(pick(trading, 'SharesOutstanding', 'sharesOutstanding'), 0)),
            metricItem('Float', formatNumber(pick(trading, 'FloatShares', 'floatShares'), 0)),
            metricItem('Insiders %', formatPercentRatio(pick(trading, 'HeldPercentInsiders', 'heldPercentInsiders'))),
            metricItem('Institutions %', formatPercentRatio(pick(trading, 'HeldPercentInstitutions', 'heldPercentInstitutions')))
        ].join(''));

        var analystHtml = sectionHtml('Analyst consensus (third-party)', [
            metricItem('Target High', formatNumber(pick(analyst, 'TargetHighPrice', 'targetHighPrice'), 2)),
            metricItem('Target Mean', formatNumber(pick(analyst, 'TargetMeanPrice', 'targetMeanPrice'), 2)),
            metricItem('Target Median', formatNumber(pick(analyst, 'TargetMedianPrice', 'targetMedianPrice'), 2)),
            metricItem('Target Low', formatNumber(pick(analyst, 'TargetLowPrice', 'targetLowPrice'), 2)),
            metricItem('Recommendation', pick(analyst, 'RecommendationKey', 'recommendationKey')),
            metricItem('Rec. Mean (1=Strong Buy … 5=Sell)', formatNumber(pick(analyst, 'RecommendationMean', 'recommendationMean'), 2)),
            metricItem('Analyst Count', formatNumber(pick(analyst, 'NumberOfAnalystOpinions', 'numberOfAnalystOpinions'), 0))
        ].join(''), pick(analyst, 'Note', 'note') ? '<p class="stock-research-note">' + escapeHtml(pick(analyst, 'Note', 'note')) + '</p>' : '');

        var actionsHtml = '';
        if (actions && actions.length) {
            var rows = actions.map(function (a) {
                var type = pick(a, 'Type', 'type') || '—';
                return '<tr>' +
                    '<td>' + escapeHtml(pick(a, 'ExDate', 'exDate') || '—') + '</td>' +
                    '<td><span class="stock-type-pill">' + escapeHtml(type) + '</span></td>' +
                    '<td>' + escapeHtml(pick(a, 'Exchange', 'exchange') || '—') + '</td>' +
                    '<td>' + escapeHtml(pick(a, 'CashAmount', 'cashAmount') == null ? '—' : formatNumber(pick(a, 'CashAmount', 'cashAmount'), 2)) + '</td>' +
                    '<td>' + escapeHtml(pick(a, 'Subject', 'subject') || '—') + '</td>' +
                    '</tr>';
            }).join('');
            actionsHtml = sectionHtml(
                'Recent corporate actions',
                '',
                '<table class="stock-actions-table"><thead><tr><th>Ex Date</th><th>Type</th><th>Exchange</th><th>Cash</th><th>Detail</th></tr></thead><tbody>' +
                rows + '</tbody></table>'
            );
        }

        var peersHtml = '';
        if (peers && peers.length) {
            var peerItems = peers.map(function (p) {
                var symbol = pick(p, 'Symbol', 'symbol') || '';
                var name = pick(p, 'Name', 'name') || '';
                return metricItem(symbol || 'Peer', name || symbol);
            }).join('');
            peersHtml = sectionHtml('Related peers', peerItems);
        }

        var disclaimer = pick(data, 'Disclaimer', 'disclaimer') ||
            'Informational only. Not investment advice. Verify before making any buy/sell decision.';
        var providerLine = [
            pick(data, 'Provider', 'provider'),
            pick(data, 'Freshness', 'freshness')
        ].filter(Boolean).join(' · ');

        var html = [
            profileHtml,
            snapshotHtml,
            valuationHtml,
            profitabilityHtml,
            growthHtml,
            healthHtml,
            dividendHtml,
            tradingHtml,
            peersHtml,
            analystHtml,
            actionsHtml,
            '<p class="stock-disclaimer">' + escapeHtml(disclaimer) + '</p>',
            providerLine ? '<p class="stock-research-note">' + escapeHtml(providerLine) + '</p>' : ''
        ].join('');

        $('#fundamentalsContent').html(html || '<p class="stock-empty">No company research data available.</p>');
    }

    function loadFundamentals() {
        if (!selected || !config.fundamentalsUrl) {
            return;
        }

        clearFundamentals();
        $('#fundamentalsStatus').text('Loading company research snapshot…');

        $.getJSON(config.fundamentalsUrl, {
            stockId: selected.id,
            exchange: selected.exchange
        }).done(function (resp) {
            if (!resp || !resp.success) {
                $('#fundamentalsStatus').text('');
                showFundamentalsError((resp && resp.message) || 'Unable to load company research data.');
                return;
            }

            $('#fundamentalsStatus').text('');
            renderFundamentals(resp.data || {});
        }).fail(function (xhr) {
            $('#fundamentalsStatus').text('');
            var message = 'Company research data is temporarily unavailable.';
            if (xhr && xhr.status === 429) {
                message = 'Too many requests. Please try again later.';
            }
            showFundamentalsError(message);
        });
    }

    function openDetail(id, exchange, name) {
        selected = { id: id, exchange: exchange, name: name };
        selectedInterval = '1d';
        $('.stock-interval-btn').removeClass('is-active');
        $('.stock-interval-btn[data-interval="1d"]').addClass('is-active');

        var range = defaultDateRange(selectedInterval);
        $('#candleFrom').val(range.from);
        $('#candleTo').val(range.to);

        $('#stockSearchPanel').prop('hidden', true);
        $('#stockDetailPanel').prop('hidden', false);
        $('#detailCompanyName').text(name || id);
        $('#detailExchange').text(exchange);
        $('#detailSymbol').text(id);
        $('#detailTimestamp').text('');
        $('#detailSummary').empty();
        $('#chartMeta').text('');
        clearFundamentals();
        destroyCharts();
        loadDetailsAndChart();
    }

    function backToResults() {
        selected = null;
        destroyCharts();
        clearFundamentals();
        $('#stockDetailPanel').prop('hidden', true);
        $('#stockSearchPanel').prop('hidden', false);
        clearError();
        setChartStatus('');
    }

    function clearSearch() {
        $('#stockQuery').val('');
        $('#stockResults').empty();
        setStatus('');
        clearError();
        lastQuery = '';
        setEmptyStateVisible(true);
        $('#stockQuery').focus();
    }

    $(function () {
        config = readConfig();
        loadProviderStatus();
        setEmptyStateVisible(true);

        $('#stockSearchForm').on('submit', function (e) {
            e.preventDefault();
            searchStocks($('#stockQuery').val());
        });

        $('#btnStockClear').on('click', clearSearch);
        $('#btnBackToResults').on('click', backToResults);
        $('#btnReloadCandles').on('click', function () {
            loadDetailsAndChart();
        });

        $('#stockResults').on('click', '.stock-exchange-btn', function () {
            var $btn = $(this);
            openDetail($btn.data('id'), $btn.data('exchange'), $btn.data('name'));
        });

        $(document).on('click', '.stock-chip[data-suggest]', function () {
            var q = $(this).data('suggest');
            $('#stockQuery').val(q);
            searchStocks(q);
        });

        $('.stock-interval-btn').on('click', function () {
            var interval = $(this).data('interval');
            selectedInterval = interval;
            $('.stock-interval-btn').removeClass('is-active');
            $(this).addClass('is-active');
            var range = defaultDateRange(interval);
            $('#candleFrom').val(range.from);
            $('#candleTo').val(range.to);
            if (selected) {
                loadCandles(range);
            }
        });
    });
}(jQuery));
