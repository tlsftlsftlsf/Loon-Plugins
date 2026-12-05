// ==============================================================================
// Loon / Quantumult X 脚本：圆通行者派件列表捕获与批量交接上传
// 1. 捕获 queryDeliverySignList 与 handonUpload 的完整请求头及请求体
// 2. 凭据就绪后自动触发：仅将 queryDeliverySignList 的 body.pageSize 改为 200
// 3. 遍历返回的全部 mailNo，逐单调用 handonUpload：仅更新 waybillNo 与当前北京时间 createTime
// 4. 严格保留其余请求头与 body 字段（含 id）不做修改
// ==============================================================================

const CONFIG = {
    STORAGE_KEYS: {
        DELIVERY_LIST_REQ: "yto_query_delivery_sign_list_req",
        HANDON_UPLOAD_REQ: "yto_handon_upload_req",
        RUNNING_UNTIL: "yto_handon_running_until",
        LAST_RUN_AT: "yto_handon_last_run_at"
    },
    URL_PATTERNS: {
        DELIVERY_LIST: /courier-app\.yto56\.com\.cn(?::\d+)?\/courierAppApi\/delivery\/queryDeliverySignList/i,
        HANDON_UPLOAD: /zunzhe-xzby\.yto56\.com\.cn(?::\d+)?\/pdaUpload\/xing\/op\/handonUpload/i
    },
    QUERY_PAGE_SIZE: 200,
    UPLOAD_CONCURRENCY: 1,
    UPLOAD_INTERVAL_MS: 50,
    REQUEST_TIMEOUT_MS: 10000,
    BATCH_MAX_MS: 100000,
    RUNNING_LOCK_TTL_MS: 110000,
    AUTO_TRIGGER_COOLDOWN_MS: 15000,
    REVERSE_CAPTURE_FRESH_MS: 10 * 60 * 1000,
    ENABLE_LOON_NOTIFY: true,
    BARK: {
        ENABLE: true,
        KEY: "BApQ6cMJmhpRwiWGQJmJJj",
        GROUP: "快递相关",
        ICON: "https://gitlab.com/lodepuly/iconlibrary/-/raw/main/App_icon/120px/KuaiDi100.png",
        TIMEOUT_MS: 5000
    }
};

// ==================== 存储与通知工具 ====================

function setStorage(key, value) {
    if (typeof $persistentStore !== "undefined" && $persistentStore.write) {
        return $persistentStore.write(String(value), key);
    }
    if (typeof $prefs !== "undefined" && $prefs.setValueForKey) {
        return $prefs.setValueForKey(String(value), key);
    }
    return false;
}

function getStorage(key) {
    if (typeof $persistentStore !== "undefined" && $persistentStore.read) {
        return $persistentStore.read(key);
    }
    if (typeof $prefs !== "undefined" && $prefs.valueForKey) {
        return $prefs.valueForKey(key);
    }
    return null;
}

function readJsonStorage(key) {
    const raw = getStorage(key);
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}

function writeJsonStorage(key, obj) {
    return setStorage(key, JSON.stringify(obj));
}

function sendLoonNotification(title, subtitle, body, attach) {
    if (!CONFIG.ENABLE_LOON_NOTIFY) {
        console.log(`[通知] ${title} | ${subtitle}\n${body}`);
        return;
    }
    if (typeof $notification !== "undefined" && $notification.post) {
        $notification.post(title, subtitle, body, attach);
    } else if (typeof $notify !== "undefined") {
        $notify(title, subtitle, body);
    } else {
        console.log(`[通知] ${title} | ${subtitle}\n${body}`);
    }
}

function httpPostWithTimeout(url, headers, body, timeoutMs) {
    return new Promise((resolve, reject) => {
        let settled = false;
        let timer = null;

        function settle(fn, value) {
            if (settled) return;
            settled = true;
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            fn(value);
        }

        timer = setTimeout(() => {
            settle(reject, new Error(`请求超时 (${timeoutMs}ms)`));
        }, timeoutMs);

        const options = { url, headers, body };

        try {
            if (typeof $httpClient !== "undefined" && $httpClient.post) {
                $httpClient.post(options, (error, response, data) => {
                    if (error) {
                        const msg = typeof error === "string" ? error : JSON.stringify(error);
                        settle(reject, new Error(msg));
                        return;
                    }
                    const statusCode =
                        response && response.status !== undefined
                            ? response.status
                            : response && response.statusCode !== undefined
                                ? response.statusCode
                                : 200;
                    settle(resolve, {
                        statusCode,
                        headers: (response && response.headers) || {},
                        body: data
                    });
                });
            } else if (typeof $task !== "undefined" && $task.fetch) {
                $task.fetch({ url, method: "POST", headers, body }).then(
                    resp => {
                        const statusCode =
                            resp && resp.statusCode !== undefined
                                ? resp.statusCode
                                : resp && resp.status !== undefined
                                    ? resp.status
                                    : 200;
                        settle(resolve, {
                            statusCode,
                            headers: (resp && resp.headers) || {},
                            body: resp ? resp.body : ""
                        });
                    },
                    err => {
                        const msg = err && err.error ? err.error : err && err.message ? err.message : String(err);
                        settle(reject, new Error(msg));
                    }
                );
            } else {
                settle(reject, new Error("当前运行环境不支持 HTTP 请求"));
            }
        } catch (err) {
            settle(reject, err instanceof Error ? err : new Error(String(err)));
        }
    });
}

async function sendBark(title, content, copyText) {
    if (!CONFIG.BARK.ENABLE || !CONFIG.BARK.KEY) return;
    const payload = {
        title,
        body: content,
        group: CONFIG.BARK.GROUP,
        copy: copyText || "",
        icon: CONFIG.BARK.ICON
    };

    try {
        await httpPostWithTimeout(
            `https://api.day.app/${CONFIG.BARK.KEY}`,
            { "Content-Type": "application/json; charset=utf-8" },
            JSON.stringify(payload),
            CONFIG.BARK.TIMEOUT_MS
        );
        console.log("✅ Bark 推送成功");
    } catch (err) {
        console.log(`❌ Bark 推送失败: ${err && err.message ? err.message : String(err)}`);
    }
}

// ==================== 时间与报文构造 ====================

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function pad2(n) {
    return String(n).padStart(2, "0");
}

function formatBeijingTime(date = new Date()) {
    const bj = new Date(date.getTime() + 8 * 3600 * 1000);
    const yyyy = bj.getUTCFullYear();
    const mm = pad2(bj.getUTCMonth() + 1);
    const dd = pad2(bj.getUTCDate());
    const hh = pad2(bj.getUTCHours());
    const mi = pad2(bj.getUTCMinutes());
    const ss = pad2(bj.getUTCSeconds());
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

function sanitizeReplayHeaders(rawHeaders) {
    const headers = {};
    if (!rawHeaders || typeof rawHeaders !== "object") return headers;
    for (const key of Object.keys(rawHeaders)) {
        // 仅剔除 HTTP/2 伪头与旧 content-length，由客户端按修改后 body 自动计算长度
        if (key.startsWith(":") || key.toLowerCase() === "content-length") {
            continue;
        }
        headers[key] = rawHeaders[key];
    }
    return headers;
}

function buildQueryDeliveryBody(capturedBodyStr) {
    const obj = JSON.parse(capturedBodyStr);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new Error("queryDeliverySignList 请求体不是有效 JSON 对象");
    }
    obj.pageSize = CONFIG.QUERY_PAGE_SIZE;
    return JSON.stringify(obj);
}

function buildHandonUploadBody(capturedBodyStr, mailNo, createTime) {
    const obj = JSON.parse(capturedBodyStr);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new Error("handonUpload 请求体不是有效 JSON 对象");
    }
    obj.waybillNo = mailNo;
    obj.createTime = createTime;
    return JSON.stringify(obj);
}

function decodeRawBody(rawBody) {
    if (typeof rawBody === "string") return rawBody;
    if (rawBody && ArrayBuffer.isView(rawBody)) {
        try {
            return typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8").decode(rawBody) : "";
        } catch (e) {
            return "";
        }
    }
    if (rawBody && typeof rawBody === "object") {
        try {
            return JSON.stringify(rawBody);
        } catch (e) {
            return "";
        }
    }
    return "";
}

function formatPreview(str, maxLen = 180) {
    const clean = String(str || "").replace(/\s+/g, " ").trim();
    if (clean.length <= maxLen) return clean;
    return clean.slice(0, maxLen) + "...";
}

function parseResponseBody(rawBody) {
    const rawText = decodeRawBody(rawBody);
    if (rawBody && typeof rawBody === "object" && !ArrayBuffer.isView(rawBody)) {
        return { json: rawBody, rawText };
    }
    if (!rawText) {
        return { json: null, rawText: "" };
    }
    try {
        return { json: JSON.parse(rawText), rawText };
    } catch (e) {
        return { json: null, rawText };
    }
}

function isHandonSuccessResponse(statusCode, json) {
    if (statusCode < 200 || statusCode >= 300) return false;
    if (!json || typeof json !== "object" || Array.isArray(json)) return false;
    if (json.success === false || String(json.success).toLowerCase() === "false") {
        return false;
    }
    if (json.success === true || String(json.success).toLowerCase() === "true") {
        return true;
    }
    if (json.code !== undefined && json.code !== null && (String(json.code) === "200" || String(json.code) === "0")) {
        return true;
    }
    if (
        json.status !== undefined &&
        json.status !== null &&
        (json.status === true || String(json.status) === "200" || String(json.status) === "0")
    ) {
        return true;
    }
    if (
        json.retCode !== undefined &&
        json.retCode !== null &&
        (String(json.retCode) === "200" || String(json.retCode) === "0")
    ) {
        return true;
    }
    if (
        Array.isArray(json.data) &&
        json.data.length > 0 &&
        !json.errorCode &&
        !json.errCode &&
        !json.errorMsg &&
        !json.errMsg &&
        !json.message &&
        !json.msg
    ) {
        return true;
    }
    return false;
}

// ==================== 业务请求与并发池 ====================

async function fetchDeliveryMailNos(listRecord) {
    const reqHeaders = sanitizeReplayHeaders(listRecord.headers);
    const reqBody = buildQueryDeliveryBody(listRecord.body);
    const res = await httpPostWithTimeout(listRecord.url, reqHeaders, reqBody, CONFIG.REQUEST_TIMEOUT_MS);

    if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error(`派件列表请求失败: HTTP ${res.statusCode}`);
    }

    const { json } = parseResponseBody(res.body);
    if (!json) {
        throw new Error("派件列表响应非有效 JSON");
    }

    if (String(json.code) !== "200" || !json.data || !Array.isArray(json.data.list)) {
        const code = json.code !== undefined ? json.code : "未知";
        const message = json.message || json.msg ? json.message || json.msg : "接口返回结构异常";
        throw new Error(`派件列表接口异常 (code=${code}): ${message}`);
    }

    const seen = new Set();
    const mailNos = [];
    for (const item of json.data.list) {
        if (!item || item.mailNo === undefined || item.mailNo === null) continue;
        const mailNo = String(item.mailNo).trim();
        if (!mailNo || seen.has(mailNo)) continue;
        seen.add(mailNo);
        mailNos.push(mailNo);
    }

    return {
        mailNos,
        haveNext: Boolean(json.data.haveNext),
        rawCount: json.data.list.length
    };
}

async function uploadSingleWaybill(handonRecord, mailNo) {
    try {
        const createTime = formatBeijingTime(new Date());
        const reqHeaders = sanitizeReplayHeaders(handonRecord.headers);
        const reqBody = buildHandonUploadBody(handonRecord.body, mailNo, createTime);
        const res = await httpPostWithTimeout(handonRecord.url, reqHeaders, reqBody, CONFIG.REQUEST_TIMEOUT_MS);

        const { json, rawText } = parseResponseBody(res.body);
        const preview = formatPreview(rawText, 180);
        console.log(`📤 handonUpload [${mailNo}] HTTP ${res.statusCode}: ${preview || "<empty>"}`);

        if (isHandonSuccessResponse(res.statusCode, json)) {
            return { ok: true, mailNo, createTime };
        }

        let reason;
        if (res.statusCode < 200 || res.statusCode >= 300) {
            const errDetail = json && (json.message || json.msg) ? json.message || json.msg : preview;
            reason = errDetail ? `HTTP ${res.statusCode} (${errDetail})` : `HTTP ${res.statusCode}`;
        } else if (!json) {
            reason = `响应非有效 JSON (${preview || "空响应"})`;
        } else {
            const code = json.code ?? json.errCode ?? json.errorCode ?? json.retCode ?? json.status;
            const msg = json.message || json.msg || json.errMsg || json.errorMsg || json.retMsg || "";
            if (code !== undefined && code !== null && msg) {
                reason = `code=${code} ${msg}`;
            } else if (code !== undefined && code !== null) {
                reason = `code=${code} (${preview || "空响应"})`;
            } else if (msg) {
                reason = `${msg} (${preview || "空响应"})`;
            } else {
                reason = `响应异常 (${preview || "空响应"})`;
            }
        }

        return { ok: false, mailNo, reason };
    } catch (err) {
        return {
            ok: false,
            mailNo,
            reason: err && err.message ? err.message : String(err)
        };
    }
}

async function runPool(items, concurrency, worker, deadlineTs, intervalMs = 0) {
    const results = new Array(items.length);
    let cursor = 0;
    const workerCount = Math.min(Math.max(1, concurrency), items.length);

    async function next() {
        while (cursor < items.length) {
            const idx = cursor++;
            const item = items[idx];
            if (Date.now() >= deadlineTs) {
                results[idx] = {
                    ok: false,
                    mailNo: item,
                    reason: "达到整体超时保护时长，跳过剩余运单"
                };
                continue;
            }
            results[idx] = await worker(item);
            if (intervalMs > 0 && cursor < items.length && Date.now() < deadlineTs) {
                await sleep(intervalMs);
            }
        }
    }

    const workers = [];
    for (let i = 0; i < workerCount; i++) {
        workers.push(next());
    }
    await Promise.all(workers);
    return results;
}

// ==================== 批量编排与捕获入口 ====================

async function runBatchHandonUpload(triggerSource) {
    const listRecord = readJsonStorage(CONFIG.STORAGE_KEYS.DELIVERY_LIST_REQ);
    const handonRecord = readJsonStorage(CONFIG.STORAGE_KEYS.HANDON_UPLOAD_REQ);

    if (!listRecord || !handonRecord) {
        const missing = [];
        if (!listRecord) missing.push("派件列表 (queryDeliverySignList)");
        if (!handonRecord) missing.push("交接上传 (handonUpload)");
        const msg = `缺少凭据: ${missing.join("、")}`;
        console.log(`⚠️ ${msg}`);
        sendLoonNotification("⚠️ 圆通批量交接无法执行", "凭据不完整", msg);
        return;
    }

    const startMs = Date.now();
    setStorage(CONFIG.STORAGE_KEYS.RUNNING_UNTIL, String(startMs + CONFIG.RUNNING_LOCK_TTL_MS));
    setStorage(CONFIG.STORAGE_KEYS.LAST_RUN_AT, String(startMs));

    try {
        console.log(`🔄 开始执行圆通批量交接上传 (触发来源: ${triggerSource})`);

        let listResult;
        try {
            listResult = await fetchDeliveryMailNos(listRecord);
        } catch (err) {
            const errMsg = err && err.message ? err.message : String(err);
            console.log(`❌ ${errMsg}`);
            sendLoonNotification("❌ 圆通派件列表获取失败", "请重新捕获凭据后重试", errMsg);
            await sendBark("❌ 圆通派件列表获取失败", errMsg, "");
            return;
        }

        const { mailNos, haveNext } = listResult;
        if (mailNos.length === 0) {
            const subtitle = "当前派件列表为空 (0 单)";
            const body = "queryDeliverySignList (pageSize=200) 未返回待交接运单";
            console.log(`📦 ${subtitle}`);
            sendLoonNotification("📦 圆通批量交接完成", subtitle, body);
            await sendBark("📦 圆通批量交接完成", `${subtitle}\n${body}`, "");
            return;
        }

        const results = await runPool(
            mailNos,
            CONFIG.UPLOAD_CONCURRENCY,
            mailNo => uploadSingleWaybill(handonRecord, mailNo),
            startMs + CONFIG.BATCH_MAX_MS,
            CONFIG.UPLOAD_INTERVAL_MS
        );

        const successList = [];
        const failedList = [];
        for (const item of results) {
            if (item && item.ok) {
                successList.push(item);
            } else if (item) {
                failedList.push(item);
            }
        }

        const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
        const title = failedList.length === 0 ? "✅ 圆通批量交接完成" : "⚠️ 圆通批量交接部分失败";
        const subtitle = `总计 ${mailNos.length} 单 | 成功 ${successList.length} 单 | 失败 ${failedList.length} 单 (${elapsedSec}s)`;

        const lines = [];
        if (haveNext) {
            lines.push("⚠️ 提示：第 1 页已达 200 条上限，服务端提示仍有后续页");
        }
        if (failedList.length > 0) {
            lines.push("❌ 失败明细：");
            failedList.forEach(item => lines.push(`• ${item.mailNo}: ${item.reason}`));
        }
        if (successList.length > 0) {
            lines.push(`✅ 成功单号 (${successList.length})：`);
            lines.push(successList.map(item => item.mailNo).join("\n"));
        }

        const fullBody = lines.join("\n");
        const copyText =
            failedList.length > 0
                ? failedList.map(item => item.mailNo).join("\n")
                : successList.map(item => item.mailNo).join("\n");

        console.log(`${title} | ${subtitle}\n${fullBody}`);
        sendLoonNotification(title, subtitle, fullBody, copyText ? { clipboard: copyText } : undefined);
        await sendBark(title, `${subtitle}\n${fullBody}`, copyText);
    } finally {
        setStorage(CONFIG.STORAGE_KEYS.RUNNING_UNTIL, "0");
    }
}

async function handleHttpRequest() {
    const runningUntil = parseInt(getStorage(CONFIG.STORAGE_KEYS.RUNNING_UNTIL) || "0", 10);
    if (runningUntil > Date.now()) {
        console.log("⏳ 检测到批量任务运行锁，直接放行请求");
        return;
    }

    const url = $request.url || "";
    const isList = CONFIG.URL_PATTERNS.DELIVERY_LIST.test(url);
    const isHandon = CONFIG.URL_PATTERNS.HANDON_UPLOAD.test(url);
    if (!isList && !isHandon) {
        return;
    }

    const rawBody =
        typeof $request.body === "string"
            ? $request.body
            : $request.body && typeof $request.body === "object"
                ? JSON.stringify($request.body)
                : "";

    let parsedBody = null;
    if (rawBody) {
        try {
            parsedBody = JSON.parse(rawBody);
        } catch (e) {
            parsedBody = null;
        }
    }

    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
        console.log(`⚠️ 捕获请求体无效，跳过存储以保护现有凭据: ${url}`);
        return;
    }

    const now = Date.now();
    const record = {
        url,
        headers: Object.assign({}, $request.headers || {}),
        body: rawBody,
        updatedAt: now
    };

    if (isList) {
        writeJsonStorage(CONFIG.STORAGE_KEYS.DELIVERY_LIST_REQ, record);
        console.log("✅ 已保存 queryDeliverySignList 请求头与请求体");

        const handonRecord = readJsonStorage(CONFIG.STORAGE_KEYS.HANDON_UPLOAD_REQ);
        const lastRunAt = parseInt(getStorage(CONFIG.STORAGE_KEYS.LAST_RUN_AT) || "0", 10);

        if (
            handonRecord &&
            handonRecord.updatedAt > lastRunAt &&
            now - handonRecord.updatedAt <= CONFIG.REVERSE_CAPTURE_FRESH_MS
        ) {
            console.log("🚀 检测到近期新捕获的 handonUpload 凭据，自动触发批量交接");
            await runBatchHandonUpload("auto-after-list");
        } else {
            sendLoonNotification(
                "📦 圆通交接凭据 1/2",
                "已捕获派件列表 (queryDeliverySignList)",
                "请继续执行一次交接上传 (handonUpload)，捕获后将自动批量上传"
            );
        }
        return;
    }

    if (isHandon) {
        writeJsonStorage(CONFIG.STORAGE_KEYS.HANDON_UPLOAD_REQ, record);
        console.log("✅ 已保存 handonUpload 请求头与请求体");

        const listRecord = readJsonStorage(CONFIG.STORAGE_KEYS.DELIVERY_LIST_REQ);
        const lastRunAt = parseInt(getStorage(CONFIG.STORAGE_KEYS.LAST_RUN_AT) || "0", 10);

        if (!listRecord) {
            sendLoonNotification(
                "📦 圆通交接凭据 1/2",
                "已捕获交接上传 (handonUpload)",
                "请进入派件列表捕获 queryDeliverySignList，捕获后将自动批量上传"
            );
        } else if (now - lastRunAt < CONFIG.AUTO_TRIGGER_COOLDOWN_MS) {
            console.log("⏱️ 处于自动触发防抖冷却期内，已更新凭据但跳过重复批量上传");
        } else {
            console.log("🚀 双接口凭据已就绪，自动触发批量交接上传");
            await runBatchHandonUpload("auto-after-handon");
        }
    }
}

(async () => {
    const isHttpRequest = typeof $request !== "undefined" && Boolean($request && $request.url);
    try {
        if (isHttpRequest) {
            await handleHttpRequest();
        } else {
            await runBatchHandonUpload("manual-cron");
        }
    } catch (err) {
        console.log(`❌ 脚本执行异常: ${err && err.message ? err.message : String(err)}`);
    } finally {
        if (typeof $done !== "undefined") {
            if (isHttpRequest) {
                $done({});
            } else {
                $done();
            }
        }
    }
})();
