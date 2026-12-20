import type { Request, Response } from 'express';
import sendResponse from '../../utils/sendResponse.js';
import type { ManagedPackageQuery, PackageActor, PackageInput, PackageListQuery, PackageUpdate } from './package.interface.js';
import type { createPackageService } from './package.service.js';

export function createPackageController(service: ReturnType<typeof createPackageService>) {
  return {
    async create(_req: Request, res: Response) {
      const actor = res.locals.user as PackageActor;
      const input = res.locals.validated as PackageInput;
      sendResponse(res, 201, 'Package created', await service.create(actor, input));
    },

    async listPublic(_req: Request, res: Response) {
      const { packages, meta } = await service.listPublic(res.locals.validated as PackageListQuery);
      sendResponse(res, 200, 'Packages listed', packages, meta);
    },

    async lookupPublic(_req: Request, res: Response) {
      const { id } = res.locals.validated as { id: string };
      sendResponse(res, 200, 'Package found', await service.lookupPublic(id));
    },

    async listManaged(_req: Request, res: Response) {
      const actor = res.locals.user as PackageActor;
      const filters = res.locals.validated as ManagedPackageQuery;
      sendResponse(res, 200, 'Packages listed', await service.listManaged(actor, filters));
    },

    async lookupManaged(_req: Request, res: Response) {
      const { id } = res.locals.validated as { id: string };
      sendResponse(res, 200, 'Package found', await service.lookupManaged(res.locals.user as PackageActor, id));
    },

    async update(_req: Request, res: Response) {
      const { id, changes } = res.locals.validated as { id: string; changes: PackageUpdate };
      sendResponse(res, 200, 'Package updated', await service.update(res.locals.user as PackageActor, id, changes));
    },

    async remove(_req: Request, res: Response) {
      const { id } = res.locals.validated as { id: string };
      await service.remove(res.locals.user as PackageActor, id);
      sendResponse(res, 200, 'Package deleted');
    },
  };
}
