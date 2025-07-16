import { PublicKey, Connection, Transaction, SystemProgram } from '@solana/web3.js';
import { Program, AnchorProvider, BN } from '@project-serum/anchor';

export interface GovernanceProposal {
  id: string;
  proposalType: 'fee_change' | 'strategy_update' | 'manager_change' | 'emergency_pause' | 'parameter_update' | 'upgrade';
  title: string;
  description: string;
  proposer: PublicKey;
  vaultId: string;
  proposedChanges: ProposalChange[];
  votingThreshold: number; // Percentage required to pass (e.g., 66 for 66%)
  timelock: number; // Hours to wait before execution
  createdAt: number;
  votingStartsAt: number;
  votingEndsAt: number;
  executionEarliestAt: number;
  status: 'pending' | 'active' | 'passed' | 'rejected' | 'executed' | 'expired' | 'cancelled';
  votes: GovernanceVote[];
  totalVotingPower: number;
  votesFor: number;
  votesAgainst: number;
  executionAttempts: number;
  lastExecutionAttempt?: number;
}

export interface ProposalChange {
  parameter: string;
  currentValue: any;
  proposedValue: any;
  rationale: string;
  riskAssessment: 'low' | 'medium' | 'high' | 'critical';
}

export interface GovernanceVote {
  voter: PublicKey;
  vote: 'for' | 'against' | 'abstain';
  votingPower: number;
  timestamp: number;
  justification?: string;
  signature: string;
}

export interface GovernanceConfig {
  minimumProposalThreshold: number; // Min governance tokens to create proposal
  quorumThreshold: number; // Min participation for valid vote
  votingPeriod: number; // Hours
  timelockPeriod: number; // Hours for normal proposals
  emergencyTimelockPeriod: number; // Hours for emergency proposals
  executionGracePeriod: number; // Hours after timelock before proposal expires
  maxActiveProposals: number;
  allowedProposers: PublicKey[];
  emergencyCouncil: PublicKey[];
}

export interface GovernanceTokenHolder {
  address: PublicKey;
  balance: number;
  votingPower: number;
  delegatedTo?: PublicKey;
  delegatedPower: number;
  lockupEnd?: number;
  votingHistory: string[]; // Proposal IDs
}

export interface GovernanceMetrics {
  totalProposals: number;
  proposalsExecuted: number;
  proposalsRejected: number;
  averageParticipation: number;
  totalGovernanceTokens: number;
  activeTokenHolders: number;
  lastProposalDate: number;
  emergencyProposalsCount: number;
}

export interface EmergencyAction {
  id: string;
  actionType: 'pause_vault' | 'stop_deposits' | 'freeze_withdrawals' | 'emergency_withdrawal' | 'manager_override';
  reason: string;
  initiator: PublicKey;
  vaultId: string;
  timestamp: number;
  executed: boolean;
  councilApprovals: PublicKey[];
  requiredApprovals: number;
  expiresAt: number;
  parameters: Record<string, any>;
}

export class MultiSigGovernanceSystem {
  private connection: Connection;
  private program: Program | null = null;
  private proposals = new Map<string, GovernanceProposal>();
  private tokenHolders = new Map<string, GovernanceTokenHolder>();
  private config: GovernanceConfig;
  private emergencyActions = new Map<string, EmergencyAction>();

  constructor(connection: Connection, config: Partial<GovernanceConfig> = {}) {
    this.connection = connection;
    this.config = {
      minimumProposalThreshold: 10000, // 10k governance tokens
      quorumThreshold: 0.15, // 15% participation required
      votingPeriod: 168, // 7 days
      timelockPeriod: 48, // 48 hours
      emergencyTimelockPeriod: 6, // 6 hours for emergencies
      executionGracePeriod: 72, // 3 days to execute after timelock
      maxActiveProposals: 10,
      allowedProposers: [],
      emergencyCouncil: [],
      ...config
    };
  }

  async initialize(provider: AnchorProvider): Promise<void> {
    this.program = provider.wallet ? new Program({} as any, provider.wallet.publicKey, provider) : null;
    this.startAutomatedProcesses();
  }

  // Create governance proposal
  async createProposal(
    proposer: PublicKey,
    vaultId: string,
    proposalData: {
      type: GovernanceProposal['proposalType'];
      title: string;
      description: string;
      changes: ProposalChange[];
      customTimelock?: number;
    }
  ): Promise<string> {
    try {
      // Validate proposer eligibility
      await this.validateProposer(proposer);

      // Check if vault exists and proposer has rights
      await this.validateVaultAccess(proposer, vaultId);

      // Check active proposal limits
      const activeProposals = Array.from(this.proposals.values())
        .filter(p => p.status === 'active').length;
      
      if (activeProposals >= this.config.maxActiveProposals) {
        throw new Error('Maximum active proposals reached');
      }

      // Determine voting threshold and timelock based on proposal type
      const { votingThreshold, timelock } = this.getProposalParameters(
        proposalData.type,
        proposalData.customTimelock
      );

      const proposalId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
      const now = Date.now();
      const votingStart = now + (60 * 60 * 1000); // Voting starts in 1 hour
      const votingEnd = votingStart + (this.config.votingPeriod * 60 * 60 * 1000);
      const executionEarliest = votingEnd + (timelock * 60 * 60 * 1000);

      const proposal: GovernanceProposal = {
        id: proposalId,
        proposalType: proposalData.type,
        title: proposalData.title,
        description: proposalData.description,
        proposer,
        vaultId,
        proposedChanges: proposalData.changes,
        votingThreshold,
        timelock,
        createdAt: now,
        votingStartsAt: votingStart,
        votingEndsAt: votingEnd,
        executionEarliestAt: executionEarliest,
        status: 'pending',
        votes: [],
        totalVotingPower: await this.getTotalVotingPower(),
        votesFor: 0,
        votesAgainst: 0,
        executionAttempts: 0
      };

      this.proposals.set(proposalId, proposal);

      console.log(`🗳️ Governance proposal created: ${proposalId}`);
      console.log(`   Type: ${proposalData.type}`);
      console.log(`   Voting starts: ${new Date(votingStart).toISOString()}`);
      console.log(`   Timelock: ${timelock} hours`);

      // Store on-chain for transparency
      await this.storeProposalOnChain(proposal);

      return proposalId;
    } catch (error) {
      console.error('Failed to create proposal:', error);
      throw new Error(`Failed to create governance proposal: ${error}`);
    }
  }

  private async validateProposer(proposer: PublicKey): Promise<void> {
    // Check if proposer has minimum governance tokens
    const tokenHolder = this.tokenHolders.get(proposer.toString());
    if (!tokenHolder || tokenHolder.votingPower < this.config.minimumProposalThreshold) {
      throw new Error(`Insufficient governance tokens. Required: ${this.config.minimumProposalThreshold}`);
    }

    // Check if proposer is on allowed list (if restricted)
    if (this.config.allowedProposers.length > 0) {
      const isAllowed = this.config.allowedProposers.some(addr => addr.equals(proposer));
      if (!isAllowed) {
        throw new Error('Proposer not authorized');
      }
    }
  }

  private async validateVaultAccess(proposer: PublicKey, vaultId: string): Promise<void> {
    // In production, verify proposer has appropriate vault permissions
    console.log(`Validating vault access for ${proposer.toString()} on vault ${vaultId}`);
  }

  private getProposalParameters(type: GovernanceProposal['proposalType'], customTimelock?: number): {
    votingThreshold: number;
    timelock: number;
  } {
    const defaults = {
      'fee_change': { votingThreshold: 51, timelock: this.config.timelockPeriod },
      'strategy_update': { votingThreshold: 66, timelock: this.config.timelockPeriod * 2 },
      'manager_change': { votingThreshold: 75, timelock: this.config.timelockPeriod * 3 },
      'emergency_pause': { votingThreshold: 51, timelock: this.config.emergencyTimelockPeriod },
      'parameter_update': { votingThreshold: 60, timelock: this.config.timelockPeriod },
      'upgrade': { votingThreshold: 80, timelock: this.config.timelockPeriod * 4 }
    };

    const params = defaults[type] || defaults['parameter_update'];
    
    return {
      votingThreshold: params.votingThreshold,
      timelock: customTimelock || params.timelock
    };
  }

  // Cast vote on proposal
  async vote(
    voter: PublicKey,
    proposalId: string,
    voteChoice: 'for' | 'against' | 'abstain',
    justification?: string
  ): Promise<boolean> {
    try {
      const proposal = this.proposals.get(proposalId);
      if (!proposal) {
        throw new Error('Proposal not found');
      }

      // Validate voting period
      const now = Date.now();
      if (now < proposal.votingStartsAt) {
        throw new Error('Voting has not started yet');
      }

      if (now > proposal.votingEndsAt) {
        throw new Error('Voting period has ended');
      }

      if (proposal.status !== 'active') {
        throw new Error(`Cannot vote on proposal with status: ${proposal.status}`);
      }

      // Check if voter already voted
      const existingVote = proposal.votes.find(v => v.voter.equals(voter));
      if (existingVote) {
        throw new Error('Voter has already cast a vote');
      }

      // Get voter's voting power
      const tokenHolder = this.tokenHolders.get(voter.toString());
      if (!tokenHolder) {
        throw new Error('Voter has no governance tokens');
      }

      // Create vote signature
      const voteMessage = `Vote ${voteChoice} on proposal ${proposalId}`;
      const signature = await this.signVote(voter, voteMessage);

      const vote: GovernanceVote = {
        voter,
        vote: voteChoice,
        votingPower: tokenHolder.votingPower,
        timestamp: now,
        justification,
        signature
      };

      // Add vote to proposal
      proposal.votes.push(vote);

      // Update vote tallies
      if (voteChoice === 'for') {
        proposal.votesFor += tokenHolder.votingPower;
      } else if (voteChoice === 'against') {
        proposal.votesAgainst += tokenHolder.votingPower;
      }

      // Add to voter's history
      tokenHolder.votingHistory.push(proposalId);

      console.log(`🗳️ Vote cast: ${voteChoice} on proposal ${proposalId}`);
      console.log(`   Voter: ${voter.toString()}`);
      console.log(`   Voting power: ${tokenHolder.votingPower}`);

      // Check if proposal should pass
      this.checkProposalStatus(proposal);

      return true;
    } catch (error) {
      console.error('Failed to cast vote:', error);
      throw error;
    }
  }

  private async signVote(voter: PublicKey, message: string): Promise<string> {
    // In production, use proper signature creation
    return Buffer.from(`${voter.toString()}:${message}:${Date.now()}`).toString('base64');
  }

  private checkProposalStatus(proposal: GovernanceProposal): void {
    const now = Date.now();
    const totalVotes = proposal.votesFor + proposal.votesAgainst;
    const participation = totalVotes / proposal.totalVotingPower;
    const passThreshold = (proposal.votingThreshold / 100) * totalVotes;

    // Check if voting period ended
    if (now > proposal.votingEndsAt) {
      // Check quorum
      if (participation < this.config.quorumThreshold) {
        proposal.status = 'rejected';
        console.log(`❌ Proposal ${proposal.id} rejected: Insufficient participation`);
        return;
      }

      // Check if passed
      if (proposal.votesFor >= passThreshold) {
        proposal.status = 'passed';
        console.log(`✅ Proposal ${proposal.id} passed: ${proposal.votesFor} for, ${proposal.votesAgainst} against`);
      } else {
        proposal.status = 'rejected';
        console.log(`❌ Proposal ${proposal.id} rejected: Insufficient support`);
      }
    }
  }

  // Execute passed proposal after timelock
  async executeProposal(proposalId: string, executor: PublicKey): Promise<boolean> {
    try {
      const proposal = this.proposals.get(proposalId);
      if (!proposal) {
        throw new Error('Proposal not found');
      }

      if (proposal.status !== 'passed') {
        throw new Error(`Cannot execute proposal with status: ${proposal.status}`);
      }

      const now = Date.now();

      // Check timelock
      if (now < proposal.executionEarliestAt) {
        const hoursRemaining = (proposal.executionEarliestAt - now) / (60 * 60 * 1000);
        throw new Error(`Timelock active. Can execute in ${hoursRemaining.toFixed(1)} hours`);
      }

      // Check grace period
      const gracePeriodEnd = proposal.executionEarliestAt + (this.config.executionGracePeriod * 60 * 60 * 1000);
      if (now > gracePeriodEnd) {
        proposal.status = 'expired';
        throw new Error('Proposal execution period expired');
      }

      // Execute proposal changes
      proposal.executionAttempts++;
      proposal.lastExecutionAttempt = now;

      try {
        await this.executeProposalChanges(proposal);
        proposal.status = 'executed';
        
        console.log(`🚀 Proposal ${proposalId} executed successfully`);
        console.log(`   Executor: ${executor.toString()}`);
        console.log(`   Changes applied: ${proposal.proposedChanges.length}`);

        return true;
      } catch (executionError) {
        console.error(`Failed to execute proposal ${proposalId}:`, executionError);
        
        // Don't mark as failed immediately - allow retries
        if (proposal.executionAttempts >= 3) {
          proposal.status = 'rejected';
          console.log(`❌ Proposal ${proposalId} marked as failed after 3 execution attempts`);
        }
        
        throw executionError;
      }
    } catch (error) {
      console.error('Proposal execution failed:', error);
      throw error;
    }
  }

  private async executeProposalChanges(proposal: GovernanceProposal): Promise<void> {
    console.log(`🔧 Executing ${proposal.proposedChanges.length} changes for proposal ${proposal.id}`);

    for (const change of proposal.proposedChanges) {
      console.log(`   Applying: ${change.parameter} = ${change.proposedValue} (was ${change.currentValue})`);
      
      switch (change.parameter) {
        case 'managementFee':
          await this.updateVaultParameter(proposal.vaultId, 'managementFee', change.proposedValue);
          break;
        
        case 'performanceFee':
          await this.updateVaultParameter(proposal.vaultId, 'performanceFee', change.proposedValue);
          break;
        
        case 'maxDeposit':
          await this.updateVaultParameter(proposal.vaultId, 'maxDeposit', change.proposedValue);
          break;
        
        case 'withdrawalFee':
          await this.updateVaultParameter(proposal.vaultId, 'withdrawalFee', change.proposedValue);
          break;
        
        case 'strategy':
          await this.updateVaultStrategy(proposal.vaultId, change.proposedValue);
          break;
        
        case 'manager':
          await this.changeVaultManager(proposal.vaultId, change.proposedValue);
          break;
        
        case 'paused':
          await this.updateVaultPauseStatus(proposal.vaultId, change.proposedValue);
          break;
        
        default:
          console.warn(`Unknown parameter: ${change.parameter}`);
      }
    }
  }

  private async updateVaultParameter(vaultId: string, parameter: string, value: any): Promise<void> {
    // In production, update the smart contract
    console.log(`📝 Updated vault ${vaultId} ${parameter} to ${value}`);
    await new Promise(resolve => setTimeout(resolve, 100)); // Simulate blockchain update
  }

  private async updateVaultStrategy(vaultId: string, strategy: string): Promise<void> {
    console.log(`🎯 Updated vault ${vaultId} strategy to ${strategy}`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  private async changeVaultManager(vaultId: string, newManager: PublicKey): Promise<void> {
    console.log(`👤 Changed vault ${vaultId} manager to ${newManager.toString()}`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  private async updateVaultPauseStatus(vaultId: string, paused: boolean): Promise<void> {
    console.log(`⏸️ ${paused ? 'Paused' : 'Unpaused'} vault ${vaultId}`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  // Emergency council actions
  async initiateEmergencyAction(
    initiator: PublicKey,
    actionType: EmergencyAction['actionType'],
    vaultId: string,
    reason: string,
    parameters: Record<string, any> = {}
  ): Promise<string> {
    try {
      // Verify initiator is emergency council member
      const isCouncilMember = this.config.emergencyCouncil.some(member => member.equals(initiator));
      if (!isCouncilMember) {
        throw new Error('Only emergency council members can initiate emergency actions');
      }

      const actionId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString();
      const now = Date.now();

      // Determine required approvals based on action severity
      const requiredApprovals = this.getRequiredEmergencyApprovals(actionType);

      const emergencyAction: EmergencyAction = {
        id: actionId,
        actionType,
        reason,
        initiator,
        vaultId,
        timestamp: now,
        executed: false,
        councilApprovals: [initiator], // Initiator automatically approves
        requiredApprovals,
        expiresAt: now + (24 * 60 * 60 * 1000), // 24 hours to execute
        parameters
      };

      this.emergencyActions.set(actionId, emergencyAction);

      console.log(`🚨 Emergency action initiated: ${actionType}`);
      console.log(`   Vault: ${vaultId}`);
      console.log(`   Reason: ${reason}`);
      console.log(`   Required approvals: ${requiredApprovals}`);

      // Auto-execute if only one approval needed (initiator)
      if (requiredApprovals === 1) {
        await this.executeEmergencyAction(actionId);
      }

      return actionId;
    } catch (error) {
      console.error('Failed to initiate emergency action:', error);
      throw error;
    }
  }

  private getRequiredEmergencyApprovals(actionType: EmergencyAction['actionType']): number {
    const approvalRequirements = {
      'pause_vault': 1, // Single council member can pause
      'stop_deposits': 1,
      'freeze_withdrawals': 2, // Requires 2 approvals
      'emergency_withdrawal': 3, // Requires 3 approvals
      'manager_override': 3
    };

    return approvalRequirements[actionType] || 2;
  }

  // Approve emergency action
  async approveEmergencyAction(actionId: string, approver: PublicKey): Promise<boolean> {
    try {
      const action = this.emergencyActions.get(actionId);
      if (!action) {
        throw new Error('Emergency action not found');
      }

      if (action.executed) {
        throw new Error('Emergency action already executed');
      }

      if (Date.now() > action.expiresAt) {
        throw new Error('Emergency action expired');
      }

      // Verify approver is council member
      const isCouncilMember = this.config.emergencyCouncil.some(member => member.equals(approver));
      if (!isCouncilMember) {
        throw new Error('Only emergency council members can approve');
      }

      // Check if already approved
      const alreadyApproved = action.councilApprovals.some(member => member.equals(approver));
      if (alreadyApproved) {
        throw new Error('Already approved by this council member');
      }

      // Add approval
      action.councilApprovals.push(approver);

      console.log(`✅ Emergency action ${actionId} approved by ${approver.toString()}`);
      console.log(`   Approvals: ${action.councilApprovals.length}/${action.requiredApprovals}`);

      // Execute if enough approvals
      if (action.councilApprovals.length >= action.requiredApprovals) {
        await this.executeEmergencyAction(actionId);
      }

      return true;
    } catch (error) {
      console.error('Failed to approve emergency action:', error);
      throw error;
    }
  }

  private async executeEmergencyAction(actionId: string): Promise<void> {
    const action = this.emergencyActions.get(actionId);
    if (!action) {
      throw new Error('Emergency action not found');
    }

    try {
      console.log(`🚀 Executing emergency action: ${action.actionType} on vault ${action.vaultId}`);

      switch (action.actionType) {
        case 'pause_vault':
          await this.updateVaultPauseStatus(action.vaultId, true);
          break;

        case 'stop_deposits':
          await this.updateVaultParameter(action.vaultId, 'depositsEnabled', false);
          break;

        case 'freeze_withdrawals':
          await this.updateVaultParameter(action.vaultId, 'withdrawalsEnabled', false);
          break;

        case 'emergency_withdrawal':
          await this.executeEmergencyWithdrawal(action.vaultId, action.parameters);
          break;

        case 'manager_override':
          await this.changeVaultManager(action.vaultId, action.parameters.newManager);
          break;
      }

      action.executed = true;
      console.log(`✅ Emergency action ${actionId} executed successfully`);

    } catch (error) {
      console.error(`Failed to execute emergency action ${actionId}:`, error);
      throw error;
    }
  }

  private async executeEmergencyWithdrawal(vaultId: string, parameters: Record<string, any>): Promise<void> {
    console.log(`💸 Executing emergency withdrawal for vault ${vaultId}`);
    // In production, execute emergency withdrawal logic
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // Governance token management
  async updateTokenHolder(address: PublicKey, balance: number): Promise<void> {
    const addressStr = address.toString();
    const existing = this.tokenHolders.get(addressStr);
    
    const tokenHolder: GovernanceTokenHolder = {
      address,
      balance,
      votingPower: balance, // 1:1 for basic tokens
      delegatedPower: existing?.delegatedPower || 0,
      votingHistory: existing?.votingHistory || [],
      ...existing
    };

    this.tokenHolders.set(addressStr, tokenHolder);
    console.log(`🏛️ Updated governance token holder: ${address.toString()} (${balance} tokens)`);
  }

  // Delegate voting power
  async delegateVotes(delegator: PublicKey, delegatee: PublicKey): Promise<boolean> {
    try {
      const delegatorStr = delegator.toString();
      const delegateeStr = delegatee.toString();
      
      const delegatorHolder = this.tokenHolders.get(delegatorStr);
      const delegateeHolder = this.tokenHolders.get(delegateeStr);
      
      if (!delegatorHolder) {
        throw new Error('Delegator has no governance tokens');
      }
      
      if (!delegateeHolder) {
        throw new Error('Delegatee not found');
      }

      // Remove previous delegation
      if (delegatorHolder.delegatedTo) {
        const previousDelegatee = this.tokenHolders.get(delegatorHolder.delegatedTo.toString());
        if (previousDelegatee) {
          previousDelegatee.delegatedPower -= delegatorHolder.votingPower;
        }
      }

      // Set new delegation
      delegatorHolder.delegatedTo = delegatee;
      delegatorHolder.votingPower = 0; // Delegator loses voting power
      delegateeHolder.delegatedPower += delegatorHolder.balance;
      delegateeHolder.votingPower += delegatorHolder.balance;

      console.log(`🤝 Voting power delegated: ${delegator.toString()} → ${delegatee.toString()}`);
      return true;
    } catch (error) {
      console.error('Failed to delegate votes:', error);
      throw error;
    }
  }

  // Get proposal details
  getProposal(proposalId: string): GovernanceProposal | null {
    return this.proposals.get(proposalId) || null;
  }

  // Get all proposals
  getAllProposals(status?: GovernanceProposal['status']): GovernanceProposal[] {
    const proposals = Array.from(this.proposals.values());
    return status ? proposals.filter(p => p.status === status) : proposals;
  }

  // Get governance metrics
  getGovernanceMetrics(): GovernanceMetrics {
    const proposals = Array.from(this.proposals.values());
    const totalTokens = Array.from(this.tokenHolders.values())
      .reduce((sum, holder) => sum + holder.balance, 0);
    
    const totalVotes = proposals.reduce((sum, p) => sum + p.votes.length, 0);
    const averageParticipation = proposals.length > 0 
      ? totalVotes / proposals.length / this.tokenHolders.size 
      : 0;

    return {
      totalProposals: proposals.length,
      proposalsExecuted: proposals.filter(p => p.status === 'executed').length,
      proposalsRejected: proposals.filter(p => p.status === 'rejected').length,
      averageParticipation,
      totalGovernanceTokens: totalTokens,
      activeTokenHolders: this.tokenHolders.size,
      lastProposalDate: Math.max(...proposals.map(p => p.createdAt), 0),
      emergencyProposalsCount: proposals.filter(p => p.proposalType === 'emergency_pause').length
    };
  }

  private async getTotalVotingPower(): Promise<number> {
    return Array.from(this.tokenHolders.values())
      .reduce((sum, holder) => sum + holder.votingPower, 0);
  }

  private async storeProposalOnChain(proposal: GovernanceProposal): Promise<void> {
    // In production, store proposal on blockchain for transparency
    console.log(`📝 Storing proposal ${proposal.id} on blockchain`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  private startAutomatedProcesses(): void {
    // Update proposal statuses every minute
    setInterval(() => {
      for (const proposal of this.proposals.values()) {
        if (proposal.status === 'pending' && Date.now() >= proposal.votingStartsAt) {
          proposal.status = 'active';
          console.log(`🗳️ Voting started for proposal ${proposal.id}`);
        }
        
        if (proposal.status === 'active' && Date.now() > proposal.votingEndsAt) {
          this.checkProposalStatus(proposal);
        }
      }

      // Clean expired emergency actions
      for (const [actionId, action] of this.emergencyActions.entries()) {
        if (!action.executed && Date.now() > action.expiresAt) {
          this.emergencyActions.delete(actionId);
          console.log(`🚨 Emergency action ${actionId} expired`);
        }
      }
    }, 60000); // Every minute
  }
}

export default MultiSigGovernanceSystem;