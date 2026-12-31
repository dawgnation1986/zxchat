// 本地类型垫片：项目未安装 @types/bcryptjs，只声明用到的方法
declare module 'bcryptjs' {
  export function compareSync(s: string, hash: string): boolean;
  export function hashSync(s: string, salt: number | string): string;
  export function compare(s: string, hash: string): Promise<boolean>;
  export function hash(s: string, salt: number | string): Promise<string>;
}
