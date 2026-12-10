export interface IBranch {
  id: string  
  branchName: string 
  createdAt: Date 
  updatedAt?: Date | null 
  projectId: string
}

export class Branch {
  public id!: string  
  public branchName!: string 
  public createdAt!: Date 
  public updatedAt?: Date | null 
  public projectId!: string

  constructor(props: IBranch){
    Object.assign(this, props)
  }
}
