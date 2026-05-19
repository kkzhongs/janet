const https = require('https');
https.get('https://mp.weixin.qq.com/s/zH3OjnJr_PwfmafYkse8nQ', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    const match = data.match(/<title>([\s\S]*?)<\/title>/);
    if (match) {
      console.log("Title:", match[1]);
    }
    const matchMeta = data.match(/<meta name="description" content="([^"]+)"/);
    if (matchMeta) {
      console.log("Desc:", matchMeta[1]);
    }
    // try to get some text content
    const textMatch = data.match(/var msg_desc = "([^"]+)";/);
    if(textMatch) console.log("msg_desc:", textMatch[1]);
    
    const textMatch2 = data.match(/var msg_title = "([^"]+)";/);
    if(textMatch2) console.log("msg_title:", textMatch2[1]);
  });
});
