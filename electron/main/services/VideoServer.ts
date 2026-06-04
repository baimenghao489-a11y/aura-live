import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { createLogger } from '#/logger'

const logger = createLogger('VideoServer')

/**
 * A minimal HTTP server that serves local video files with proper Range support.
 * This is more reliable than Electron's protocol.handle + net.fetch for video streaming.
 */
class VideoServer {
  private server: http.Server | null = null
  private port = 0

  /** Start the server on a random available port */
  start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        // Handle CORS preflight
        if (req.method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Range',
            'Access-Control-Max-Age': '86400',
          })
          res.end()
          return
        }

        try {
          // Strip query string from URL (e.g. ?t=123 cache buster)
          const urlPath = (req.url || '').split('?')[0]
          const rawUrl = decodeURIComponent(urlPath)
          // Remove leading /
          const filePath = rawUrl.startsWith('/') ? rawUrl.slice(1) : rawUrl

          logger.debug(`视频请求: ${req.url} → ${filePath}`)

          if (!fs.existsSync(filePath)) {
            logger.warn(`视频文件不存在: ${filePath}`)
            res.writeHead(404)
            res.end('File not found')
            return
          }

          const stat = fs.statSync(filePath)
          if (!stat.isFile()) {
            res.writeHead(400)
            res.end('Not a file')
            return
          }

          const ext = path.extname(filePath).toLowerCase()
          const mimeTypes: Record<string, string> = {
            '.mp4': 'video/mp4',
            '.webm': 'video/webm',
            '.ogg': 'video/ogg',
            '.flv': 'video/x-flv',
            '.ts': 'video/mp2t',
            '.mkv': 'video/x-matroska',
            '.avi': 'video/x-msvideo',
            '.mov': 'video/quicktime',
            '.mp3': 'audio/mpeg',
            '.wav': 'audio/wav',
            '.m4a': 'audio/mp4',
          }
          const mimeType = mimeTypes[ext] || 'application/octet-stream'

          // Handle Range requests (required for video seeking/progress)
          const rangeHeader = req.headers.range
          if (rangeHeader) {
            // Parse "bytes=start-end" or "bytes=start-"
            const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader)
            if (!match) {
              res.writeHead(400)
              res.end('Invalid range')
              return
            }
            const start = parseInt(match[1], 10)
            const end = match[2] ? parseInt(match[2], 10) : stat.size - 1

            if (start >= stat.size || end >= stat.size) {
              res.writeHead(416, {
                'Content-Range': `bytes */${stat.size}`,
              })
              res.end()
              return
            }

            const chunkSize = end - start + 1

            res.writeHead(206, {
              'Content-Type': mimeType,
              'Content-Length': chunkSize,
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Accept-Ranges': 'bytes',
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-cache',
            })

            const stream = fs.createReadStream(filePath, { start, end })
            stream.pipe(res)
            stream.on('error', (err) => {
              logger.warn(`视频流读取错误: ${filePath}`, err)
              res.end()
            })
          } else {
            // Full file response
            res.writeHead(200, {
              'Content-Type': mimeType,
              'Content-Length': stat.size,
              'Accept-Ranges': 'bytes',
              'Access-Control-Allow-Origin': '*',
            })

            const stream = fs.createReadStream(filePath)
            stream.pipe(res)
            stream.on('error', (err) => {
              logger.warn(`视频流读取错误: ${filePath}`, err)
              res.end()
            })
          }
        } catch (err) {
          logger.warn(`VideoServer 处理请求失败: ${req.url}`, err)
          res.writeHead(500)
          res.end('Internal server error')
        }
      })

      // Listen on port 0 → OS assigns a random available port
      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server?.address()
        if (addr && typeof addr === 'object') {
          this.port = addr.port
          logger.info(`视频服务已启动: http://127.0.0.1:${this.port}`)
          resolve(this.port)
        } else {
          reject(new Error('无法获取视频服务端口'))
        }
      })

      this.server.on('error', (err) => {
        logger.error('视频服务启动失败', err)
        reject(err)
      })
    })
  }

  /** Get the base URL for video files */
  getBaseUrl(): string {
    return `http://127.0.0.1:${this.port}`
  }

  /** Convert a local file path to a server URL */
  pathToUrl(filePath: string): string {
    // Use encodeURI (not encodeURIComponent) to keep / unencoded in the path
    // encodeURI preserves: A-Z a-z 0-9 ; , / ? : @ & = + $ - _ . ! ~ * ' ( ) #
    // This gives a clean URL like: http://127.0.0.1:PORT/D:/path/中文/file.mp4
    const normalized = filePath.replace(/\\/g, '/')
    return `${this.getBaseUrl()}/${encodeURI(normalized)}`
  }

  /** Stop the server */
  stop(): void {
    if (this.server) {
      this.server.close()
      this.server = null
      logger.info('视频服务已停止')
    }
  }
}

export const videoServer = new VideoServer()
