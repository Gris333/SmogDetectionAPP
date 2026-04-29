function classifyAqi(aqi) {
  if (!Number.isFinite(aqi) || aqi <= 0) {
    return {
      level: "未知",
      label: "暂无数据",
      color: "#94a3b8",
      advice: "空气质量数据暂不可用，请稍后重试。"
    };
  }

  if (aqi <= 50) {
    return { level: "一级", label: "优", color: "#22c55e", advice: "空气质量令人满意，适合正常外出。" };
  }

  if (aqi <= 100) {
    return { level: "二级", label: "良", color: "#84cc16", advice: "空气质量可接受，敏感人群可适当关注。" };
  }

  if (aqi <= 150) {
    return { level: "三级", label: "轻度污染", color: "#f59e0b", advice: "敏感人群应减少长时间户外活动。" };
  }

  if (aqi <= 200) {
    return { level: "四级", label: "中度污染", color: "#f97316", advice: "建议减少户外停留时间，并做好防护。" };
  }

  if (aqi <= 300) {
    return { level: "五级", label: "重度污染", color: "#ef4444", advice: "建议佩戴口罩，尽量避免外出运动。" };
  }

  return { level: "六级", label: "严重污染", color: "#7c3aed", advice: "建议减少外出，敏感人群尽量留在室内。" };
}

module.exports = {
  classifyAqi
};
