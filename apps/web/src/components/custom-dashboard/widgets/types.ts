export interface WidgetProps {
  serverId: string;
  canActions: boolean;
}

// A server the user can view; isConnected is undefined when the status feed doesn't cover it
export interface DashboardServerInfo {
  id: string;
  name: string;
  isConnected?: boolean;
}
