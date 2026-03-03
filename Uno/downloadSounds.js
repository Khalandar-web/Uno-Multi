const https = require('https');
const fs = require('fs');
const path = require('path');

function fetchSound(query, filename) {
    const searchUrl = 'https://www.myinstants.com/en/search/?name=' + encodeURIComponent(query);
    const options = { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } };
    https.get(searchUrl, options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
            // Look for the mp3 path in the page source
            const match = data.match(/play\('(\/media\/sounds\/[^']+)'\)/);
            if (match && match[1]) {
                const mp3Url = 'https://www.myinstants.com' + match[1];
                console.log('Found ' + query + ' -> ' + mp3Url);
                const file = fs.createWriteStream(path.join(__dirname, 'public', 'assets', filename));
                https.get(mp3Url, options, (mp3Res) => {
                    mp3Res.pipe(file);
                    console.log('Downloaded ' + filename);
                });
            } else {
                console.log('Could not find sound for ' + query);
            }
        });
    }).on('error', err => console.error(err));
}

const dir = path.join(__dirname, 'public', 'assets');
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

// faaahhh meme sound
fetchSound('faaahhh', 'faaahhh.mp3');
// aaag scream meme sound
fetchSound('scream', 'aaag.mp3');
