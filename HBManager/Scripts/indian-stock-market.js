(function ($) {
    'use strict';

    var config = {};
    var lastQuery = '';
    var selected = null;
    var searchInFlight = false;
    var detailsInFlight = false;

    function readConfig() {
        var el = document.getElementById('ismConfig');
        if (!el) {
            return {};
        }

        return {
            searchUrl: el.getAttribute('data-search-url'),
            detailsUrl: el.getAttribute('data-details-url'),
            providerUrl: el.getAttribute('data-provider-url')
        };
    }

    function setStatus(message) {
        $('#ismStatus').text(message || '');
    }

    function setDetailStatus(message) {
        $('#ismDetailStatus').text(message || '');
    }

    function showError(message, retryHandler) {
        $('#ismErrorText').text(message || 'Something went wrong.');
        $('#ismError').prop('hidden', false);
        $('#btnIsmRetry').off('click').on('click', function () {
            if (typeof retryHandler === 'function') {
                retryHandler();
            }
        });
    }

    function clearError() {
        $('#ismError').prop('hidden', true);
        $('#ismErrorText').text('');
    }

    function showDetailError(message, retryHandler) {
        $('#ismDetailErrorText').text(message || 'Something went wrong.');
        $('#ismDetailError').prop('hidden', false);
        $('#btnIsmDetailRetry').off('click').on('click', function () {
            if (typeof retryHandler === 'function') {
                retryHandler();
            }
        });
    }

    function clearDetailError() {
        $('#ismDetailError').prop('hidden', true);
        $('#ismDetailErrorText').text('');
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

    function toneClass(value) {
        var n = Number(value);
        if (value === null || value === undefined || value === '' || isNaN(n) || n === 0) {
            return '';
        }
        return n > 0 ? 'is-gain' : 'is-loss';
    }

    function setEmptyStateVisible(visible) {
        var el = document.getElementById('ismEmptyState');
        if (!el) {
            return;
        }
        el.hidden = !visible;
    }

    function loadProviderStatus() {
        if (!config.providerUrl) {
            return;
        }

        $.getJSON(config.providerUrl)
            .done(function (resp) {
                if (!resp || !resp.success || !resp.data) {
                    $('#ismProviderBadge').text('Provider status unavailable');
                    return;
                }

                var d = resp.data;
                var parts = [];
                parts.push(d.provider || 'Indian Stock Market API');
                if (d.healthy === false) {
                    parts.push('unhealthy');
                } else {
                    parts.push('ready');
                }
                if (d.message) {
                    parts.push(d.message);
                }
                $('#ismProviderBadge').text(parts.join(' · '));
            })
            .fail(function () {
                $('#ismProviderBadge').text('Provider status unavailable');
            });
    }

    function exchangeLines(item) {
        var lines = [];
        var nse = item.Exchanges ? item.Exchanges.NSE : (item.exchanges ? item.exchanges.NSE : null);
        var bse = item.Exchanges ? item.Exchanges.BSE : (item.exchanges ? item.exchanges.BSE : null);

        if (nse && (nse.Listed || nse.listed)) {
            lines.push('<li>NSE verified: ' + escapeHtml(nse.ProviderSymbol || nse.providerSymbol || ((nse.Symbol || nse.symbol || item.Id || item.id) + '.NS')) +
                (nse.ListedName || nse.listedName ? ' — ' + escapeHtml(nse.ListedName || nse.listedName) : '') + '</li>');
        } else {
            lines.push('<li>NSE: Not confirmed</li>');
        }

        if (bse && (bse.Listed || bse.listed)) {
            lines.push('<li>BSE verified: ' + escapeHtml(bse.ProviderSymbol || bse.providerSymbol || ((bse.Symbol || bse.symbol || item.Id || item.id) + '.BO')) +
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
                '" data-exchange="NSE" data-name="' + escapeAttr(item.CompanyName || item.companyName || id) +
                '" data-link="' + escapeAttr(nse.ProviderSymbol || nse.providerSymbol || (id + '.NS')) + '">Open NSE link</button>';
        }

        if (bse && (bse.Listed || bse.listed)) {
            html += '<button type="button" class="stock-exchange-btn" data-id="' + escapeAttr(id) +
                '" data-exchange="BSE" data-name="' + escapeAttr(item.CompanyName || item.companyName || id) +
                '" data-link="' + escapeAttr(bse.ProviderSymbol || bse.providerSymbol || (id + '.BO')) + '">Open BSE link</button>';
        }

        if (!html) {
            html = '<span class="stock-empty">No confirmed exchange action</span>';
        }

        return html;
    }

    function renderResults(payload) {
        var results = (payload && (payload.Results || payload.results)) || [];
        var $root = $('#ismResults').empty();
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
                $('#ismQuery').focus();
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
        $('#btnIsmSearch').prop('disabled', true);
        $('#ismDetailPanel').prop('hidden', true);
        $('#ismSearchPanel').prop('hidden', false);

        $.getJSON(config.searchUrl, { q: q })
            .done(function (resp) {
                if (!resp || resp.success === false) {
                    showError((resp && resp.message) || 'Indian Stock Market API is temporarily unavailable.', function () {
                        searchStocks(lastQuery);
                    });
                    setStatus('');
                    return;
                }

                var provider = resp.data && (resp.data.Provider || resp.data.provider);
                setStatus((resp.message || ((resp.data && (resp.data.Results || resp.data.results) || []).length + ' result(s)')) +
                    (provider ? ' · ' + provider : ''));
                renderResults(resp.data || {});
            })
            .fail(function (xhr) {
                var message = 'Indian Stock Market API is temporarily unavailable.';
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
                $('#btnIsmSearch').prop('disabled', false);
            });
    }

    function summaryItem(label, value, cls) {
        return '<div class="stock-summary-item ' + (cls || '') + '"><span class="label">' + escapeHtml(label) +
            '</span><span class="value">' + escapeHtml(value) + '</span></div>';
    }

    function fundItem(label, value) {
        if (value === null || value === undefined || value === '' || value === '—') {
            return '';
        }
        return '<div class="stock-fund-item"><span class="label">' + escapeHtml(label) +
            '</span><span class="value">' + escapeHtml(value) + '</span></div>';
    }

    function renderDetails(data) {
        if (!data) {
            $('#ismDetailSummary').empty();
            $('#ismDetailExtras').empty();
            return;
        }

        var change = data.Change != null ? data.Change : data.change;
        var changePct = data.ChangePercent != null ? data.ChangePercent : data.changePercent;
        var latest = data.LatestPrice != null ? data.LatestPrice : data.latestPrice;

        var summaryHtml = [
            summaryItem('Latest', formatNumber(latest, 2), 'is-hero'),
            summaryItem('Change', formatSigned(change, 2), toneClass(change)),
            summaryItem('Change %', formatSigned(changePct, 2) + '%', toneClass(changePct)),
            summaryItem('Open', formatNumber(data.Open != null ? data.Open : data.open, 2)),
            summaryItem('High', formatNumber(data.High != null ? data.High : data.high, 2)),
            summaryItem('Low', formatNumber(data.Low != null ? data.Low : data.low, 2)),
            summaryItem('Prev Close', formatNumber(data.PreviousClose != null ? data.PreviousClose : data.previousClose, 2)),
            summaryItem('Volume', formatNumber(data.Volume != null ? data.Volume : data.volume, 0)),
            summaryItem('Currency', data.Currency || data.currency || 'INR')
        ].join('');

        $('#ismDetailSummary').html(summaryHtml);

        var extras = '';
        extras += fundItem('Ticker', data.Ticker || data.ticker);
        extras += fundItem('Verified link', data.VerifiedLink || data.verifiedLink);
        extras += fundItem('Year high', formatNumber(data.YearHigh != null ? data.YearHigh : data.yearHigh, 2));
        extras += fundItem('Year low', formatNumber(data.YearLow != null ? data.YearLow : data.yearLow, 2));
        extras += fundItem('Market cap', formatCompactInr(data.MarketCap != null ? data.MarketCap : data.marketCap));
        extras += fundItem('P/E', formatNumber(data.PeRatio != null ? data.PeRatio : data.peRatio, 2));
        extras += fundItem('Dividend yield', formatNumber(data.DividendYield != null ? data.DividendYield : data.dividendYield, 2));
        extras += fundItem('Book value', formatNumber(data.BookValue != null ? data.BookValue : data.bookValue, 2));
        extras += fundItem('EPS', formatNumber(data.EarningsPerShare != null ? data.EarningsPerShare : data.earningsPerShare, 2));
        extras += fundItem('Sector', data.Sector || data.sector);
        extras += fundItem('Industry', data.Industry || data.industry);
        extras += fundItem('Provider', data.Provider || data.provider);
        extras += fundItem('Source', data.SourceMode || data.sourceMode);
        extras += fundItem('Alternate exchange', data.AlternateExchange || data.alternateExchange);
        extras += fundItem('Alternate ticker', data.AlternateTicker || data.alternateTicker);

        if (extras) {
            $('#ismDetailExtras').html(
                '<section class="stock-fund-section"><h4>Indian Stock Market API fields</h4>' +
                '<div class="stock-fund-grid">' + extras + '</div></section>'
            );
        } else {
            $('#ismDetailExtras').empty();
        }

        $('#ismDisclaimer').text(data.Disclaimer || data.disclaimer || 'Informational only. Not investment advice.');

        var ts = data.DataTimestamp || data.dataTimestamp || '';
        if (ts) {
            var parsed = new Date(ts);
            $('#ismDetailTimestamp').text(isNaN(parsed.getTime()) ? ts : parsed.toLocaleString('en-IN'));
        } else {
            $('#ismDetailTimestamp').text('');
        }
    }

    function openDetails(stockId, exchange, companyName) {
        if (!stockId || !exchange) {
            return;
        }

        if (detailsInFlight) {
            setDetailStatus('Loading stock details…');
            return;
        }

        selected = {
            stockId: stockId,
            exchange: exchange,
            companyName: companyName || stockId
        };

        clearDetailError();
        detailsInFlight = true;
        setDetailStatus('Loading stock details…');
        $('#ismSearchPanel').prop('hidden', true);
        $('#ismDetailPanel').prop('hidden', false);
        $('#ismDetailCompanyName').text(selected.companyName);
        $('#ismDetailExchange').text(selected.exchange);
        $('#ismDetailSymbol').text(selected.stockId);
        $('#ismDetailSummary').empty();
        $('#ismDetailExtras').empty();
        $('#ismDisclaimer').text('');

        $.getJSON(config.detailsUrl, { stockId: selected.stockId, exchange: selected.exchange })
            .done(function (resp) {
                if (!resp || resp.success === false) {
                    showDetailError((resp && resp.message) || 'Unable to load details.', function () {
                        openDetails(selected.stockId, selected.exchange, selected.companyName);
                    });
                    setDetailStatus('');
                    return;
                }

                var data = resp.data || {};
                $('#ismDetailCompanyName').text(data.CompanyName || data.companyName || selected.companyName);
                $('#ismDetailExchange').text(data.Exchange || data.exchange || selected.exchange);
                $('#ismDetailSymbol').text(data.Ticker || data.ticker || data.Symbol || data.symbol || selected.stockId);
                renderDetails(data);
                setDetailStatus('Details loaded');
            })
            .fail(function (xhr) {
                var message = 'Indian Stock Market API is temporarily unavailable.';
                if (xhr && xhr.status === 429) {
                    message = 'Too many requests. Please try again later.';
                }
                showDetailError(message, function () {
                    openDetails(selected.stockId, selected.exchange, selected.companyName);
                });
                setDetailStatus('');
            })
            .always(function () {
                detailsInFlight = false;
            });
    }

    function clearAll() {
        lastQuery = '';
        selected = null;
        $('#ismQuery').val('');
        $('#ismResults').empty();
        setStatus('');
        clearError();
        clearDetailError();
        setEmptyStateVisible(true);
        $('#ismDetailPanel').prop('hidden', true);
        $('#ismSearchPanel').prop('hidden', false);
        $('#ismQuery').focus();
    }

    $(function () {
        config = readConfig();
        loadProviderStatus();

        $('#ismSearchForm').on('submit', function (e) {
            e.preventDefault();
            searchStocks($('#ismQuery').val());
        });

        $('#btnIsmClear').on('click', clearAll);

        $(document).on('click', '.stock-chip', function () {
            var suggest = $(this).attr('data-suggest') || '';
            $('#ismQuery').val(suggest);
            searchStocks(suggest);
        });

        $(document).on('click', '.stock-exchange-btn', function () {
            var id = $(this).attr('data-id');
            var exchange = $(this).attr('data-exchange');
            var name = $(this).attr('data-name');
            openDetails(id, exchange, name);
        });

        $('#btnIsmBack').on('click', function () {
            $('#ismDetailPanel').prop('hidden', true);
            $('#ismSearchPanel').prop('hidden', false);
            setDetailStatus('');
            clearDetailError();
        });
    });
}(jQuery));
