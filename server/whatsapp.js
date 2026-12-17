/**
 * MIQAT JOURNEYHUB — WHATSAPP NOTIFICATION ENGINE
 * 
 * Target receiving number: taken from MIQAT_WHATSAPP_RECEIVER at boot. It is a
 * real person's number, so it lives in the environment, not in this file.
 * 
 * Technical Architecture:
 * 1. Client-assisted direct dispatch:
 *    Generates safe, encoded universal WhatsApp URLs (https://wa.me/<receiver>?text=...)
 *    Pre-fills the official Arabic notification template.
 *    Customer clicks 'Send' in WhatsApp to initiate direct chat.
 * 
 * 2. Official WhatsApp Business Platform API Readiness:
 *    Prepared interface for Meta Cloud API (graph.facebook.com/v20.0/{PHONE_NUMBER_ID}/messages)
 *    Requires server environment variables:
 *      - WHATSAPP_CLOUD_API_TOKEN
 *      - WHATSAPP_PHONE_NUMBER_ID
 *      - WHATSAPP_BUSINESS_ACCOUNT_ID
 *    Reports status honestly if tokens are unconfigured (does not fake delivery).
 */

// The receiving number comes from the environment, not from the code: it is a
// real person's phone number and a repository is not where it belongs. With no
// value set the platform still works, it just has no WhatsApp target, and the
// boot line says so instead of printing a number.
const WHATSAPP_RECEIVER_PHONE_LOCAL = String(process.env.MIQAT_WHATSAPP_RECEIVER || '').trim();
const WHATSAPP_RECEIVER_PHONE_INTL = WHATSAPP_RECEIVER_PHONE_LOCAL
  ? (WHATSAPP_RECEIVER_PHONE_LOCAL.startsWith('0') ? '20' + WHATSAPP_RECEIVER_PHONE_LOCAL.slice(1) : WHATSAPP_RECEIVER_PHONE_LOCAL)
  : '';

/**
 * Format timestamp in friendly Arabic / Egyptian local time
 */
function formatRequestTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: true
    }).format(date);
  } catch (e) {
    return date.toISOString().replace('T', ' ').substring(0, 19);
  }
}

/**
 * Compose official Arabic WhatsApp notification text
 */
function composeWhatsAppMessage({
  requestId,
  customerName,
  customerPhone,
  programName,
  programCategory,
  timestamp
}) {
  const formattedTime = timestamp ? (typeof timestamp === 'string' && timestamp.includes(':') ? timestamp : formatRequestTime(new Date(timestamp))) : formatRequestTime();

  return [
    'طلب جديد من منصة ميقات',
    '',
    `رقم الطلب: ${requestId || '—'}`,
    `اسم العميل: ${customerName || '—'}`,
    `رقم العميل: ${customerPhone || '—'}`,
    `البرنامج المطلوب: ${programName || '—'}`,
    `نوع البرنامج: ${programCategory || '—'}`,
    `وقت الطلب: ${formattedTime}`,
    '',
    'يرجى مراجعة الطلب والتواصل مع العميل.'
  ].join('\n');
}

/**
 * Generate universal WhatsApp URL
 */
function generateWhatsAppUrl(payload) {
  const message = composeWhatsAppMessage(payload);
  const encoded = encodeURIComponent(message);
  return {
    recipientPhone: WHATSAPP_RECEIVER_PHONE_INTL,
    recipientDisplay: WHATSAPP_RECEIVER_PHONE_LOCAL,
    messageText: message,
    waLink: `https://wa.me/${WHATSAPP_RECEIVER_PHONE_INTL}?text=${encoded}`
  };
}

/**
 * Check official WhatsApp Business Platform API readiness
 */
function getOfficialApiStatus() {
  const token = process.env.WHATSAPP_CLOUD_API_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (token && phoneId) {
    return {
      isConfigured: true,
      mode: 'official_cloud_api',
      message: 'Official WhatsApp Business Cloud API credentials detected.'
    };
  }

  return {
    isConfigured: false,
    mode: 'prefilled_universal_link',
    message: 'Official WhatsApp Cloud API credentials are not configured. The pre-filled WhatsApp link uses the receiver configured in MIQAT_WHATSAPP_RECEIVER.'
  };
}

module.exports = {
  WHATSAPP_RECEIVER_PHONE_LOCAL,
  WHATSAPP_RECEIVER_PHONE_INTL,
  composeWhatsAppMessage,
  generateWhatsAppUrl,
  getOfficialApiStatus,
  formatRequestTime
};
