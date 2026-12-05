// ============================================
// Loon 脚本：提取喜鸟收件人真实手机号
// 兼容 queryReceiverDesensitization 与旧版 receiverPhone 接口
// 点击通知复制到剪贴板，不跳转
// ============================================

/**
 * 从接口返回的 data 字段中提取收件人手机号与姓名。
 * @param {*} data 接口响应中的 data 字段（旧版为字符串，新版为对象）
 * @returns {{ phone: string, receiverName: string }}
 */
function extractReceiverInfo(data) {
    if (typeof data === 'string' || typeof data === 'number') {
        return { phone: String(data).trim(), receiverName: '' };
    }
    if (data && typeof data === 'object') {
        const rawPhone = data.receiverPhone || data.phone || data.mobile;
        const phone = rawPhone !== undefined && rawPhone !== null ? String(rawPhone).trim() : '';
        const receiverName = data.receiverName !== undefined && data.receiverName !== null
            ? String(data.receiverName).trim()
            : '';
        return { phone, receiverName };
    }
    return { phone: '', receiverName: '' };
}

const url = (typeof $request !== 'undefined' && $request && $request.url) ? $request.url : '';
const isTargetUrl = url.includes('queryReceiverDesensitization') || url.includes('receiverPhone');

if (isTargetUrl && typeof $response !== 'undefined' && $response && $response.body) {
    try {
        const body = JSON.parse($response.body);

        if (body && body.success === true && body.data) {
            const { phone, receiverName } = extractReceiverInfo(body.data);

            if (phone) {
                const content = receiverName
                    ? `📱 手机号：${phone}\n👤 收件人：${receiverName}`
                    : `📱 手机号：${phone}`;

                // 写入剪贴板，并将 openUrl 设置为当前 App 的 URL Scheme
                // 点击通知时自动复制手机号，并直接唤起/停留在多多买菜门店端，绝不跳进 Loon
                $notification.post(
                    '收件人手机号',
                    '点击自动复制，留在当前应用',
                    content,
                    {
                        clipboard: phone,
                        openUrl: "netbar://"    // 唤起多多买菜门店端
                    }
                );

                console.log(`[56xiniao] ✅ 提取成功: ${phone}${receiverName ? ` (${receiverName})` : ''}`);
            } else {
                console.log(`[56xiniao] ⚠️ 未在响应中找到有效手机号: ${$response.body}`);
            }
        } else {
            console.log(`[56xiniao] ⚠️ 接口返回未成功或无 data: ${$response.body}`);
        }
    } catch (e) {
        console.log(`[56xiniao] ❌ 解析错误: ${e.message}`);
    }
}

$done({});
