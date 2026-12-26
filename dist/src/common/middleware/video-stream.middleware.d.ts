import type { NextFunction, Request, Response } from 'express';
export declare function videoStreamMiddleware(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
