/* 页面外面给的东西 */
declare global {
  interface Window {
    BOARD_LIVE?: any; // 由看板服务打开时才有：地址、钥匙、是哪块看板
    claude?: any; // 发布成网页时，外壳给的能力：存储、模型、附件、剪贴板
  }
  const claude: any;
  type Timer = ReturnType<typeof setTimeout> | number;
}
export {};
