const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const sharp = require('sharp');
const fs = require('fs-extra');
const path = require('path');

async function stickerCommand(sock, from, msg) {
    try {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const messageContent = msg.message?.imageMessage || msg.message?.videoMessage || quoted?.imageMessage || quoted?.videoMessage;

        if (!messageContent) {
            return await sock.sendMessage(from, { text: '❌ Please reply to an image or video with *.s* to create a sticker.' }, { quoted: msg });
        }

        const isVideo = !!(messageContent.videoMessage || (quoted && quoted.videoMessage));
        if (isVideo && (messageContent.seconds > 10 || (quoted?.videoMessage?.seconds > 10))) {
            return await sock.sendMessage(from, { text: '❌ Video is too long. Max 10 seconds allowed for stickers.' }, { quoted: msg });
        }

        await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } });

        const type = messageContent.videoMessage || (quoted && quoted.videoMessage) ? 'video' : 'image';
        const stream = await downloadContentFromMessage(messageContent, type);
        let buffer = Buffer.from([]);
        for await (const chunk of stream) {
            buffer = Buffer.concat([buffer, chunk]);
        }

        const tmpDir = path.join(__dirname, '../tmp');
        await fs.ensureDir(tmpDir);
        const inputPath = path.join(tmpDir, `input_${Date.now()}.${type === 'video' ? 'mp4' : 'jpg'}`);
        const outputPath = path.join(tmpDir, `output_${Date.now()}.webp`);

        await fs.writeFile(inputPath, buffer);

        if (type === 'image') {
            await sharp(buffer)
                .resize(512, 512, {
                    fit: 'contain',
                    background: { r: 0, g: 0, b: 0, alpha: 0 }
                })
                .webp()
                .toFile(outputPath);
        } else {
            // For video stickers, we'd ideally use ffmpeg, but since I have sharp for images, 
            // and the user specifically asked for "tasvir" (image), I'll focus on image.
            // If it's a video, I'll try to use ffmpeg if available or just return error for now to keep it simple as requested.
            return await sock.sendMessage(from, { text: '❌ Currently only image stickers are supported.' }, { quoted: msg });
        }

        const stickerBuffer = await fs.readFile(outputPath);
        await sock.sendMessage(from, { sticker: stickerBuffer }, { quoted: msg });

        // Cleanup
        await fs.remove(inputPath);
        await fs.remove(outputPath);
        await sock.sendMessage(from, { react: { text: '✅', key: msg.key } });

    } catch (error) {
        console.error('Sticker Error:', error);
        await sock.sendMessage(from, { text: '❌ Error creating sticker: ' + error.message }, { quoted: msg });
    }
}

module.exports = stickerCommand;
