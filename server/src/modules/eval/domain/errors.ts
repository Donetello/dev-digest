/** Raised by the repository when a case name clashes with another case of the same owner. */
export class NameTakenError extends Error {
  constructor() {
    super('A case with this name already exists');
    this.name = 'NameTakenError';
  }
}
