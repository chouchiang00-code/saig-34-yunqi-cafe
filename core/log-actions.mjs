// The database stores these labels. Keep them stable so existing records still match.
export const logActions=Object.freeze({
  startup:'服务启动',reset:'复位演示数据',restorePlan:'恢复示例班表',availability:'编辑可用时段',
  shift:'修改班次',replan:'重新排班',request:'申请调班',handleRequest:'处理调班',
  train:'培训打卡',start:'上岗',pause:'暂停计时',resume:'继续计时',finish:'下岗结算',
  unknown:'未知操作'
})
