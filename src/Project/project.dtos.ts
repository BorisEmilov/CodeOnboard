import {z} from 'zod'

export const createProjectSchema = z.object({
  name: z.string(),
  repoOwner: z.string()
});
export type createProjectDto = z.infer<typeof createProjectSchema>
