export declare const DRIVE: string;
export declare function shipToDrive(dir: string, opts?: { rclone?: (args: string[]) => string; dest?: string; trash?: (file: string, name: string) => void }): { name: string; md5: string }[];
