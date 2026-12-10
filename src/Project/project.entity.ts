export interface IProject {
  id: string
  name: string     
  repoOwner: string
  createdAt: Date
  updatedAt?: Date | null
  userId: string
}

export class Project {
  public id!: string
  public name!: string     
  public repoOwner!: string
  public createdAt!: Date
  public updatedAt?: Date | null
  public userId!: string

  constructor(props: IProject){
    Object.assign(this, props)
  }
}
