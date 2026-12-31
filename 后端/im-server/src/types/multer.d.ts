// 本地类型垫片：项目未安装 @types/multer，这里只声明用到的 memoryStorage
declare module 'multer' {
  export function memoryStorage(options?: any): any;
  export function diskStorage(options?: any): any;
  const multer: any;
  export default multer;
}
