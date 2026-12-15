export type AvailabilityDay = {
  date: string;
  enabled: boolean;
  /** Pomos disponibles para ese día. */
  capacity: number;
  /** Pedidos registrados por cliente para ese día (para que el cliente vea su pedido). */
  ordersByCustomer?: Record<string, number>;
};
