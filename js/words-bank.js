/**
 * CEFR A1 - B2 标准大词库元数据与按需异步加载器（共 3,666 词）
 * 数据源自 Oxford 3000/5000 CEFR 分级表与 ECDICT（MIT License），按词频排序。
 */
const CEFR_LEVELS = [
  { id: 'A1', label: 'A1 入门', short: 'A1', count: 892, desc: 'Oxford CEFR 入门高频核心词', accent: '#1e8a6e' },
  { id: 'A2', label: 'A2 初级', short: 'A2', count: 787, desc: '日常交流与生活进阶词', accent: '#2c7fb8' },
  { id: 'B1', label: 'B1 中级', short: 'B1', count: 690, desc: '学习职场与观点表达词', accent: '#c97a2b' },
  { id: 'B2', label: 'B2 中高', short: 'B2', count: 1297, desc: '深度阅读与学术拓展词', accent: '#a8443a' }
];

const UNIT_SIZE = 50;

const WordBankLoader = (() => {
  const cache = {};
  const inflight = {};

  async function loadLevel(levelId) {
    const key = String(levelId || 'A1').toUpperCase();
    if (cache[key]) return cache[key];
    if (inflight[key]) return inflight[key];

    const url = `./data/${key.toLowerCase()}.json`;
    inflight[key] = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
        return res.json();
      })
      .then((list) => {
        cache[key] = list;
        delete inflight[key];
        return list;
      })
      .catch((err) => {
        delete inflight[key];
        throw err;
      });

    return inflight[key];
  }

  function getCached(levelId) {
    return cache[String(levelId || 'A1').toUpperCase()] || null;
  }

  function getTotalCount() {
    return CEFR_LEVELS.reduce((sum, l) => sum + l.count, 0);
  }

  return {
    loadLevel,
    getCached,
    getTotalCount
  };
})();
