export class EmailDeliveryError extends Error {
  constructor(readonly retryable: boolean) {
    super('Email delivery failed');
    this.name = 'EmailDeliveryError';
  }
}
