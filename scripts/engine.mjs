import {copyFileSync,mkdirSync} from 'node:fs'
mkdirSync('public/engine',{recursive:true})
for(const file of ['stockfish-18-lite-single.js','stockfish-18-lite-single.wasm'])copyFileSync('node_modules/stockfish/bin/'+file,'public/engine/'+file)
copyFileSync('node_modules/stockfish/Copying.txt','public/engine/Copying.txt')
