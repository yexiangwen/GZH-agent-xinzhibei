const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function renderReminderEmail(event, approveUrl) {
  const title = escapeHtml(event.name);
  const date = escapeHtml(event.date);
  const angle = escapeHtml(event.angle);
  const approve = escapeHtml(approveUrl);
  const testNote=event.test?`【指定日期测试】模拟时间：${event.test.simulatedAt}。这封邮件不占用正式提醒记录。`:'';
  const intro=event.category==='custom'?`专题：${event.name}。提醒时间：${event.sendAt||event.date}（北京时间）。提醒时间并不代表活动发生日期。`:`${event.name} · 节日日期 ${event.date}。`;
  const text = `${testNote?testNote+'\n\n':''}${intro}\n建议方向：${event.angle}\n\n生成一篇待审核草稿：${approveUrl}\n不想制作可直接忽略本邮件；同一选题不会重复提醒。\n\n打开链接后还需确认；草稿不会自动发布。`;
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:28px 12px;background:#f5f7f3;font-family:Arial,'Microsoft YaHei',sans-serif;color:#263b2e"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:auto;background:#ffffff;border:1px solid #e2e9df;border-radius:16px"><tr><td style="padding:32px"><p style="margin:0 0 10px;color:#63876b;font-size:13px;letter-spacing:2px">内容工作台 · 选题提醒</p><h1 style="margin:0 0 18px;font-size:26px;line-height:1.4;color:#234c33">${title}</h1><p style="margin:0 0 16px;line-height:1.8">${date} 即将到来。这里有一个可以准备的公众号选题：</p><div style="padding:16px;background:#f3f7f1;border-left:4px solid #5b8b63;line-height:1.8;border-radius:6px">${angle}</div><p style="margin:24px 0 14px;line-height:1.7">想让工作台先生成一篇供你修改的草稿吗？</p><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:0 10px 10px 0"><a href="${approve}" style="display:inline-block;padding:13px 20px;background:#356b48;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">接受 · 生成待审核草稿</a></td><td style="padding:0 0 10px"><span style="display:inline-block;padding:12px 19px;background:#ffffff;color:#66766b;border:1px solid #d9e2da;border-radius:8px">忽略本次，无需操作</span></td></tr></table><p style="margin:16px 0 0;color:#66766b;font-size:13px;line-height:1.7">点击按钮后会打开确认页；草稿不会自动发布公众号。</p><p style="margin:18px 0 0;color:#66766b;font-size:12px;line-height:1.7">按钮无法点击？复制链接到浏览器：<br><a href="${approve}" style="color:#356b48;text-decoration:underline;overflow-wrap:anywhere">生成草稿</a></p></td></tr></table></body></html>`;
  let rendered=event.category==='custom'?html.replace(`${date} 即将到来。这里有一个可以准备的公众号选题：`,`这是你安排的专题提醒。发送时间：${escapeHtml(event.sendAt||event.date)}（北京时间），不代表活动日期。`):html;
  if(testNote)rendered=rendered.replace('<h1 style=',`<p style="padding:12px;background:#fff4dc;border-radius:8px;line-height:1.7">${escapeHtml(testNote)}</p><h1 style=`);
  return { text, html:rendered };
}
