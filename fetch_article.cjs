const https = require('https');

https.get('https://mp.weixin.qq.com/s/zH3OjnJr_PwfmafYkse8nQ', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    // 匹配正文内容
    const match = data.match(/id="js_content"[^>]*>([\s\S]*?)<\/div>/);
    if (match) {
      // 简单剥离HTML标签
      let text = match[1].replace(/<[^>]+>/g, '\n').replace(/\s+/g, ' ');
      console.log(text.substring(0, 8000));
    } else {
      console.log("Could not find js_content");
    }
  });
}).on('error', (err) => {
  console.error(err);
});
