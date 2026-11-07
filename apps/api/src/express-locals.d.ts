import type { Agent } from '@tapreview/shared';

declare global {
  namespace Express {
    interface Locals {
      agent?: Agent;
    }
  }
}
