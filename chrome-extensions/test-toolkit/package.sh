#!/bin/bash
# Chrome 扩展打包脚本
# 使用方法: ./package.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PARENT_DIR="$(dirname "$SCRIPT_DIR")"
EXTENSION_NAME="test-toolkit"
ZIP_FILE="${PARENT_DIR}/${EXTENSION_NAME}.zip"

echo "开始打包 Chrome 扩展..."
echo "扩展目录: ${SCRIPT_DIR}"
echo "输出文件: ${ZIP_FILE}"

cd "${SCRIPT_DIR}"

TEMP_DIR=$(mktemp -d)
echo "临时目录: ${TEMP_DIR}"

echo "复制文件..."
cp manifest.json popup.html popup.js popup.css "${TEMP_DIR}/"

if [ -d "icons" ]; then
    mkdir -p "${TEMP_DIR}/icons"
    find icons -name "*.png" -exec cp {} "${TEMP_DIR}/icons/" \;
fi

cd "${TEMP_DIR}"
zip -r "${ZIP_FILE}" . -q
cd - > /dev/null

rm -rf "${TEMP_DIR}"

if [ -f "${ZIP_FILE}" ]; then
    FILE_SIZE=$(du -h "${ZIP_FILE}" | cut -f1)
    echo "✓ 打包完成!"
    echo "  文件: ${ZIP_FILE}"
    echo "  大小: ${FILE_SIZE}"
else
    echo "✗ 打包失败!"
    exit 1
fi
