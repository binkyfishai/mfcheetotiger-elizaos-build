import { logger, type IAgentRuntime, type Project, type ProjectAgent } from '@elizaos/core';
import { character } from './character.ts';
import autoTraderPlugin from './plugins/auto-trader.ts';

const initCharacter = ({ runtime }: { runtime: IAgentRuntime }) => {
  logger.info('MF CHEETO TIGER AGI initializing. TYPE SHIT.');
};

export const projectAgent: ProjectAgent = {
  character,
  plugins: [autoTraderPlugin],
  init: async (runtime: IAgentRuntime) => await initCharacter({ runtime }),
};

const project: Project = {
  agents: [projectAgent],
};

export { character } from './character.ts';

export default project;
