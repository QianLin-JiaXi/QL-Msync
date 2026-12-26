## QL-Msync

一个轻量级的多服务器 Web 文件管理面板。通过部署在服务端的小型加密脚本（支持 PHP / Node.js / Python / Go），实现对远程目录的浏览、文件传输、系统监控及流量审计。

所有通信均经过双层 AES-256-GCM 加密和 HMAC 校验，确保文件操作过程中的安全性。前端界面纯静态，无需安装任何客户端软件，浏览器即可使用。

## 功能特性

- **文件管理**：浏览、上传、下载、新建、重命名、删除、复制、移动。
- **批量操作**：支持多选文件进行批量下载（服务端打包 ZIP）、批量删除。
- **大文件支持**：
  - 读取限制提升至 100MB。
  - 打包下载支持最大 10GB。
  - 采用分块传输，避免内存溢出。
- **系统监控**：
  - 实时查看 CPU 负载、内存、磁盘空间及运行时间。
  - 访问日志记录与分析（支持 DDoS 特征检测）。
- **工具箱**：内置哈希计算、HMAC 签名、Base64 编解码、正则测试、自签证书生成等实用工具。
- **脚本自更新**：PHP/Node/Python 支持在线一键更新管理脚本，Go 需手动替换二进制。

## 项目结构

```text
ql-msync/
├── index.html          # 主界面
├── app.js              # 前端核心逻辑
├── style.css           # 样式文件 (如有)
└── manager_script_template/
    ├── php.txt         # PHP 模板
    ├── nodejs.txt      # Node.js 模板
    ├── python.txt      # Python 模板
    └── go.txt          # Go 模板
```

> **注意**：模板文件中的 `{{KEY_B64}}` 是占位符，在“添加服务器”时会被替换为生成的随机 32 字节密钥的 Base64 编码。

## 快速开始

### 1. 启动前端

由于使用了 Web Crypto API 和本地资源加载，建议通过本地 HTTP 服务访问，而不是直接打开文件。

```bash
# 使用 Python
cd ql-msync
python3 -m http.server 8080

# 或使用 Node.js
npx http-server -p 8080
```

访问 `http://localhost:8080`。

### 2. 添加服务器

1. 点击顶栏的 **“添加服务器”**。
2. 填写服务器名称和根 URL（例如 `https://example.com`）。
3. 选择服务端脚本语言（PHP 最通用，推荐优先使用）。
4. 设置主密码（用于加密本地存储的密钥信息，至少 10 位）。
5. 按照提示下载生成的管理脚本和密钥文件。

### 3. 部署服务端脚本

根据选择的语言，将下载的脚本部署到服务器指定目录：

#### PHP (推荐)
1. 在 Web 根目录下创建随机目录（例如 `/var/www/html/msync-server-cli-abc123/`）。
2. 上传 `manager.php` 到该目录。
3. 确保 PHP 7.4+ 且 `openssl` 扩展已启用。
4. 配置 Nginx/Apache 禁止直接下载该目录下的文件（脚本会自动创建 `.htaccess` 或 `.msync_state` 保护机制，但最好手动确认 Web 服务器不暴露静态文件读取权限）。

#### Node.js
1. 安装 Node.js 18+。
2. 将 `manager.js` 放入目录。
3. 运行：`node manager.js` (监听 `127.0.0.1:8123`)。
4. 配置 Nginx 反向代理：
   ```nginx
   location = /msync-server-cli-abc123/manager.php {
       proxy_pass http://127.0.0.1:8123;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
   }
   ```

#### Python
1. 安装依赖：`pip install cryptography`。
2. 将 `manager.py` 放入目录。
3. 运行：`python3 manager.py` (监听 `127.0.0.1:8124`)。
4. 配置 Nginx 反向代理至 8124 端口。

#### Go
1. 交叉编译二进制：
   ```bash
   GOOS=linux GOARCH=amd64 go build -o msync-manager manager.go
   ```
2. 上传 `msync-manager` 到服务器目录。
3. 运行：`./msync-manager` (监听 `127.0.0.1:8125`)。
4. 配置 Nginx 反向代理至 8125 端口。

## 安全机制

- **密钥管理**：每台服务器使用独立的 32 字节随机密钥。前端通过 Vault 加密存储。
- **传输加密**：
  - 内层：AES-256-GCM (密钥 K_inner)
  - 外层：AES-256-GCM (密钥 K_outer)
  - 完整性：HMAC-SHA256 (密钥 K_mac)
- **防重放**：每个请求携带唯一 `RID` 和时间戳，服务端维护最近 10,000 个 RID 记录。
- **路径安全**：所有文件操作均经过 `safe_path` 校验，防止目录穿越和符号链接攻击。

## 配置说明 (服务端)

各语言模板文件顶部定义了关键限制参数，可根据需要调整：

| 参数 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `MAX_BODY` | 25MB | 单次 HTTP 请求体最大大小 |
| `MAX_READ_SIZE` | 100MB | 单次 `read` 命令允许读取的最大文件大小 |
| `MAX_APPEND_READ` | 100MB | 追加读取的最大文件大小 |
| `RATE_LIMIT_PER_MIN` | 2000 | 每分钟允许的请求数 |
| `TREE_HASH_MAX_FILES` | 50000 | 目录树哈希计算的最大文件数 |
| `TRAFFIC_RETENTION_DAYS` | 30 | 流量日志保留天数 |
