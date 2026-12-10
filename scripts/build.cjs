const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..');
process.chdir(root);
fs.mkdirSync('vendor',{recursive:true});
for(const name of ['react','react-dom']) {
    fs.copyFileSync(require.resolve(`${name}/package.json`).replace(/package.json$/,`umd/${name}.production.min.js`),`vendor/${name}.production.min.js`);
    fs.copyFileSync(require.resolve(`${name}/package.json`).replace(/package.json$/,'LICENSE'),`vendor/${name}.LICENSE.txt`);
}
execFileSync(process.execPath,[require.resolve('tailwindcss/lib/cli.js'),'-i','src/styles.css','-o','styles.css','--minify'],{stdio:'inherit'});
const html=fs.readFileSync('index.html','utf8');
for(const script of html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g))new (require('node:vm').Script)(script[1]);
console.log('App, Styles und lokale React-Bibliotheken bereit.');
