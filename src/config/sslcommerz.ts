import env from './env.js';

const isSandbox = (process.env.SSLCOMMERZ_IS_SANDBOX ?? 'true') === 'true';
const storeId = process.env.SSLCOMMERZ_STORE_ID;
const storePassword =
  process.env.SSLCOMMERZ_STORE_PASSWORD;
const returnBase = `${env.BETTER_AUTH_URL}/api/v1/payments/sslcommerz`;

export const sslcommerzConfig = {
  isSandbox,
  storeId,
  storePassword,
  sessionApiUrl: isSandbox
    ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
    : "https://securepay.sslcommerz.com/gwprocess/v4/api.php",
  validationApiUrl: isSandbox
    ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php",
  transactionApiUrl: isSandbox
    ? "https://sandbox.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php"
    : "https://securepay.sslcommerz.com/validator/api/merchantTransIDvalidationAPI.php",
  successUrl:
    process.env.SSLCOMMERZ_SUCCESS_URL || `${returnBase}/success`,
  failUrl:
    process.env.SSLCOMMERZ_FAIL_URL || `${returnBase}/fail`,
  cancelUrl:
    process.env.SSLCOMMERZ_CANCEL_URL || `${returnBase}/cancel`,
  ipnUrl:
    process.env.SSLCOMMERZ_IPN_URL,
};
