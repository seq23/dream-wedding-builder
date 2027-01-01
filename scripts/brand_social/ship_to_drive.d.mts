export declare const DRIVE: string;
export declare function shipToDrive(dir: string, opts?: { rclone?: (args: string[]) => string; dest?: string }): { name: string; md5: string }[];
