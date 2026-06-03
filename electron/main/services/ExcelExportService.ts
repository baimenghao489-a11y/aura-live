import * as path from 'node:path'
import { dialog } from 'electron'
import ExcelJS from 'exceljs'
import { createLogger } from '#/logger'
import { monitorHistoryDao } from '#/database'

const logger = createLogger('ExcelExport')

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN')
}

function formatDuration(ms?: number): string {
  if (!ms) return '未知'
  const seconds = Math.floor(ms / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}小时${m}分钟`
  if (m > 0) return `${m}分钟${s}秒`
  return `${s}秒`
}

export async function exportMonitorHistoryExcel(historyId: string): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    const record = monitorHistoryDao.getHistoryById(historyId)
    if (!record) {
      return { success: false, error: '找不到指定的历史记录' }
    }

    const hostName = record.hostName || '未知主播'
    const dateStr = record.startTime ? new Date(record.startTime).toLocaleDateString('zh-CN').replace(/\//g, '-') : 'unknown'
    const defaultName = `${hostName}_${dateStr}_直播数据报表.xlsx`

    const result = await dialog.showSaveDialog({
      title: '导出直播数据报表',
      defaultPath: defaultName,
      filters: [{ name: 'Excel 文件', extensions: ['xlsx'] }],
    })

    if (result.canceled || !result.filePath) {
      return { success: false, error: '用户取消' }
    }

    const workbook = new ExcelJS.Workbook()
    workbook.creator = '灵犀 Aura Live'
    workbook.created = new Date()

    // ===== Sheet 1: 直播概览 =====
    const overviewSheet = workbook.addWorksheet('直播概览', {
      views: [{ state: 'frozen', ySplit: 1 }],
    })

    overviewSheet.columns = [
      { header: '指标', key: 'metric', width: 20 },
      { header: '数值', key: 'value', width: 25 },
    ]

    // 样式：表头
    const headerRow = overviewSheet.getRow(1)
    headerRow.font = { bold: true, size: 12 }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } }
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 }

    const overviewData: { metric: string; value: string }[] = [
      { metric: '主播', value: hostName },
      { metric: '平台', value: record.platform },
      { metric: '开播时间', value: formatDate(record.startTime) },
      { metric: '下播时间', value: record.endTime ? formatDate(record.endTime) : '-' },
      { metric: '直播时长', value: formatDuration(record.duration) },
    ]

    // 流量数据
    if (record.trafficStats) {
      const ts = record.trafficStats
      overviewData.push(
        { metric: '累计观看', value: ts.totalPV.toLocaleString() },
        { metric: '直播推荐FEED占比', value: `${ts.feedRatio}%` },
        { metric: '直播推荐流量', value: ts.feedPV.toLocaleString() },
        { metric: '直播广场占比', value: `${ts.squareRatio}%` },
        { metric: '直播广场流量', value: ts.squarePV.toLocaleString() },
        { metric: '搜索占比', value: `${ts.searchRatio}%` },
        { metric: '搜索流量', value: ts.searchPV.toLocaleString() },
        { metric: '短视频占比', value: `${ts.videoRatio}%` },
        { metric: '短视频进入数值', value: ts.videoPV.toLocaleString() },
        { metric: '其他占比', value: `${ts.otherRatio}%` },
        { metric: '其他流量', value: ts.otherPV.toLocaleString() },
      )
    }

    // 转化数据
    if (record.conversionStats) {
      const cs = record.conversionStats
      overviewData.push(
        { metric: 'UV价值', value: cs.uvValue.toFixed(2) },
        { metric: '粉丝成交占比', value: `${cs.fanGMVRatio}%` },
        { metric: '购买粉丝数值', value: cs.fanBuyerCount.toLocaleString() },
        { metric: '客单价', value: `¥${cs.avgOrderPrice.toFixed(2)}` },
        { metric: '订单转化率', value: `${cs.orderConversionRate}%` },
      )
    }

    // 交易数据
    if (record.tradeStats) {
      const ts = record.tradeStats
      overviewData.push(
        { metric: '总订单数', value: ts.totalOrders.toLocaleString() },
        { metric: '已付款订单', value: ts.paidOrders.toLocaleString() },
        { metric: '总GMV', value: `¥${ts.totalGMV.toFixed(2)}` },
        { metric: '已付款GMV', value: `¥${ts.paidGMV.toFixed(2)}` },
      )
    }

    // 投放数据
    if (record.paidTrafficStats) {
      const pts = record.paidTrafficStats
      overviewData.push(
        { metric: '投放占比', value: `${pts.paidRatio}%` },
        { metric: '投放流量', value: pts.paidPV.toLocaleString() },
        { metric: '投放金额', value: `¥${pts.cost.toFixed(2)}` },
        { metric: '投放销售额', value: `¥${pts.directGMV.toFixed(2)}` },
        { metric: '投放ROI', value: pts.directROI.toFixed(2) },
        { metric: '整体ROI', value: pts.overallROI.toFixed(2) },
        { metric: '投放额占比', value: record.tradeStats?.paidGMV ? `${((pts.cost / record.tradeStats.paidGMV) * 100).toFixed(2)}%` : '-' },
      )
    }

    overviewSheet.addRows(overviewData)

    // ===== Sheet 2: 商品销售明细 =====
    if (record.tradeStats?.productStats?.length) {
      const productSheet = workbook.addWorksheet('商品销售明细', {
        views: [{ state: 'frozen', ySplit: 1 }],
      })

      productSheet.columns = [
        { header: '序号', key: 'index', width: 6 },
        { header: '商品ID', key: 'productId', width: 18 },
        { header: '商品名称', key: 'productTitle', width: 40 },
        { header: '单价', key: 'price', width: 12 },
        { header: '销量', key: 'quantity', width: 8 },
        { header: '销售额', key: 'amount', width: 14 },
        { header: '已付款销量', key: 'paidQuantity', width: 12 },
        { header: '已付款销售额', key: 'paidAmount', width: 14 },
      ]

      const pHeaderRow = productSheet.getRow(1)
      pHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
      pHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } }

      const sorted = [...record.tradeStats.productStats].sort((a, b) => b.paidAmount - a.paidAmount)
      for (let i = 0; i < sorted.length; i++) {
        const p = sorted[i]
        productSheet.addRow({
          index: i + 1,
          productId: p.productId,
          productTitle: p.productTitle,
          price: p.price,
          quantity: p.quantity,
          amount: p.amount,
          paidQuantity: p.paidQuantity,
          paidAmount: p.paidAmount,
        })
      }

      // 金额列格式化
      for (let col = 4; col <= 8; col++) {
        if (col === 4 || col === 6 || col === 8) {
          productSheet.getColumn(col).numFmt = '¥#,##0.00'
        }
      }
    }

    // ===== Sheet 3: 订单明细 =====
    if (record.tradeStats?.orders?.length) {
      const orderSheet = workbook.addWorksheet('订单明细', {
        views: [{ state: 'frozen', ySplit: 1 }],
      })

      orderSheet.columns = [
        { header: '订单ID', key: 'orderId', width: 22 },
        { header: '买家昵称', key: 'nickName', width: 16 },
        { header: '商品ID', key: 'productId', width: 18 },
        { header: '商品名称', key: 'productTitle', width: 35 },
        { header: '金额', key: 'price', width: 12 },
        { header: '订单状态', key: 'orderStatus', width: 10 },
        { header: '下单时间', key: 'orderTime', width: 20 },
      ]

      const oHeaderRow = orderSheet.getRow(1)
      oHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
      oHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } }

      const sortedOrders = [...record.tradeStats.orders].sort((a, b) => b.order_ts - a.order_ts)
      for (const order of sortedOrders) {
        orderSheet.addRow({
          orderId: order.msg_id?.split('#')[0] || '',
          nickName: order.nick_name,
          productId: order.product_id,
          productTitle: order.product_title,
          price: order.price,
          orderStatus: order.order_status,
          orderTime: order.order_ts ? new Date(order.order_ts * 1000).toLocaleString('zh-CN') : '',
        })
      }

      orderSheet.getColumn(5).numFmt = '¥#,##0.00'
    }

    // 写入文件
    await workbook.xlsx.writeFile(result.filePath)
    logger.info(`Excel 导出成功: ${result.filePath}`)

    return { success: true, filePath: result.filePath }
  } catch (err: any) {
    logger.error('Excel 导出失败', err)
    return { success: false, error: err.message || '导出失败' }
  }
}
