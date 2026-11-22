(function (window, document) {
    "use strict";

    var endpointElement = document.querySelector('meta[name="application-error-endpoint"]');
    var endpoint = endpointElement && endpointElement.getAttribute("content");
    if (!endpoint) {
        return;
    }

    var pendingReports = [];
    var reporting = false;
    var correlationId = createCorrelationId();
    var capturedExceptions = [];

    function createCorrelationId() {
        var cryptoObject = window.crypto || window.msCrypto;
        if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
            return cryptoObject.randomUUID();
        }

        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (character) {
            var randomValue = Math.random() * 16 | 0;
            var value = character === "x" ? randomValue : (randomValue & 3 | 8);
            return value.toString(16);
        });
    }

    function sendReport(report) {
        if (reporting) {
            if (pendingReports.length < 20) {
                pendingReports.push(report);
            } else {
                console.warn("Client error report queue is full; an error report was dropped.");
            }
            return;
        }

        reporting = true;
        try {
            report.correlationId = correlationId;
            var body = JSON.stringify(report);
            while (new Blob([body]).size > 30000 && report.stackTrace.length > 0) {
                report.stackTrace = report.stackTrace.slice(0, Math.floor(report.stackTrace.length * 0.75));
                body = JSON.stringify(report);
            }

            window.fetch(endpoint, {
                method: "POST",
                credentials: "omit",
                keepalive: true,
                headers: {
                    "Content-Type": "application/json;charset=UTF-8"
                },
                body: body
            }).then(function (response) {
                if (!response.ok) {
                    console.warn("Client error report was rejected with status " + response.status + ".");
                }
            }).catch(function (error) {
                console.warn("Client error report could not be sent.", error);
            }).then(function () {
                reporting = false;
                flushPendingReports();
            });
        } catch (error) {
            reporting = false;
            console.warn("Client error report could not be sent.", error);
            window.setTimeout(flushPendingReports, 0);
        }
    }

    function reportError(exceptionType, message, stackTrace) {
        sendReport({
            exceptionType: String(exceptionType || "JavaScriptError").slice(0, 512),
            message: String(message || "Unknown client-side error").slice(0, 2000),
            stackTrace: String(stackTrace || "").slice(0, 12000)
        });
    }

    function captureException(error, context) {
        if (error && (typeof error === "object" || typeof error === "function")) {
            if (capturedExceptions.indexOf(error) !== -1) {
                return;
            }

            capturedExceptions.push(error);
            if (capturedExceptions.length > 100) {
                capturedExceptions.shift();
            }
        }

        var exceptionType = error && error.name ? error.name : "JavaScriptError";
        var message = error && error.message ? error.message : String(error || "Unknown client-side error");
        var stackTrace = error && error.stack ? error.stack : "";
        if (context) {
            stackTrace += (stackTrace ? "\n" : "") + "Context: " + String(context);
        }

        reportError(exceptionType, message, stackTrace);
    }

    window.HBManagerErrorLogger = {
        captureException: captureException
    };

    function flushPendingReports() {
        while (pendingReports.length > 0 && !reporting) {
            sendReport(pendingReports.shift());
            if (reporting) {
                break;
            }
        }
    }

    window.addEventListener("error", function (event) {
        var error = event.error;
        var source = event.filename ? String(event.filename).split(/[?#]/)[0] : "";
        if (source) {
            source += "; line: " + (event.lineno || "") +
                "; column: " + (event.colno || "");
        }

        captureException(
            error || new Error(event.message || "JavaScript error"),
            source ? "Source: " + source : "");
    });

    window.addEventListener("unhandledrejection", function (event) {
        var reason = event.reason || new Error("Unhandled promise rejection");
        if (typeof reason !== "object" && typeof reason !== "function") {
            var rejectionError = new Error(String(reason));
            rejectionError.name = "UnhandledPromiseRejection";
            reason = rejectionError;
        }
        captureException(reason, "Unhandled promise rejection");
    });
}(window, document));
