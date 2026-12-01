// 人民币官网价，单位为分 / 百万 token。缓存创建（官方 Anthropic API 当前为 0）按未命中计。
// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
export const DEEPSEEK_COST_UNITS_PER_YUAN = 100_000_000;

const FLASH = new Set(['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp',
  'deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017']);
const PRO = new Set(['deepseek-v4-pro', 'deepseek-v4-pro-0813']);
const FLASH_CURRENT_RATES_SINCE = Date.parse('2026-09-10T12:00:00+08:00');
const PRO_CURRENT_RATES_SINCE = Date.parse('2026-08-17T00:00:00+08:00');

// 法定节假日当天（MMDD），2026 年仅列出本价格表涵盖的日期。
// https://app.www.gov.cn/govdata/gov/202411/12/521605/article.html
const holidays = {
  2026: new Set([925, 1001, 1002, 1003]),
  2027: new Set([101, 205, 206, 207, 208, 405, 501, 502, 609, 915, 1001, 1002, 1003]),
};

// 档位顺序对应扫描缓存中的索引，修改映射时需更新缓存格式版本。
// 每档依次为未命中输入、输出、命中输入。
const rates = [null, [100, 400, 2], [200, 800, 4], [450, 1350, 15], [900, 2700, 30]];
export const DEEPSEEK_MAX_PRICE_TIER = rates.length - 1;

// undefined 表示其他模型，0 表示 DeepSeek 暂无可用价格。
export function deepSeekPriceTier(model, timestamp) {
  const id = typeof model === 'string' ? model.trim().toLowerCase().replace(/\[1m\]$/, '') : '';
  if (!id.startsWith('deepseek-')) return undefined;
  if (!Number.isFinite(timestamp)) return 0;
  const flash = FLASH.has(id);
  if (flash ? timestamp < FLASH_CURRENT_RATES_SINCE : !PRO.has(id) || timestamp < PRO_CURRENT_RATES_SINCE) return 0;

  const beijing = new Date(timestamp + 8 * 60 * 60 * 1000);
  const dates = holidays[beijing.getUTCFullYear()];
  if (!dates) return 0;
  const day = beijing.getUTCDay();
  const hour = beijing.getUTCHours();
  const peak = day >= 1 && day <= 5 &&
    ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)) &&
    !dates.has((beijing.getUTCMonth() + 1) * 100 + beijing.getUTCDate());
  return (flash ? 1 : 3) + Number(peak);
}

export function deepSeekCostUnits(tier, [input, output, cacheRead, cacheCreation]) {
  const [missRate, outputRate, hitRate] = rates[tier];
  return (input + cacheCreation) * missRate + output * outputRate + cacheRead * hitRate;
}
