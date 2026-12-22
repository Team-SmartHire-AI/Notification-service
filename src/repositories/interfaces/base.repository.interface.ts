export interface IReadRepository<T, ID = string> {
  findAll(): Promise<T[]>;
  findById(id: ID): Promise<T | null>;
}

export interface IWriteRepository<T, ID = string> {
  create(item: T): Promise<T>;
  update(id: ID, data: Partial<T>): Promise<T | null>;
  delete(id: ID): Promise<boolean>;
}

export interface IBaseRepository<T, ID = string>
  extends IReadRepository<T, ID>, IWriteRepository<T, ID> {}
