import type { Request, NextFunction, Response } from 'express';

type ControllerResponse<Input> = Response<unknown, { validated: Input }>;
type Controller<Input> = (req: Request, res: ControllerResponse<Input>) => Promise<void>;

export default function catchAsync<Input = unknown>(controller: Controller<Input>) {
  return (req: Request, res: ControllerResponse<Input>, next: NextFunction) =>
    controller(req, res).catch(next);
}
