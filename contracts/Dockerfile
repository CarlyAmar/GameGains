FROM ubuntu:24.04

ARG SOLANA_ID=/home/carly/.config/solana/id.json

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install system dependencies
RUN apt-get update && apt-get install -y \
    curl \
    wget \
    git \
    build-essential \
    pkg-config \
    libudev-dev \
    llvm \
    libclang-dev \
    protobuf-compiler \
    libssl-dev \
    ca-certificates 

# Install Rust
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
ENV PATH="/root/.cargo/bin:${PATH}"

# Install Solana CLI
RUN sh -c "curl --proto '=https' --tlsv1.2 -sSfL https://solana-install.solana.workers.dev | bash"
ENV PATH="/root/.local/share/solana/install/active_release/bin:${PATH}"

# Install Node.js and npm
RUN curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get -y update && apt-get install -y nodejs && rm -rf /var/lib/apt/lists/*

# Install Yarn
RUN npm install -g yarn

# Install Anchor CLI
RUN cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
RUN avm install latest
RUN avm use latest

# Set working directory
WORKDIR /gamegains/contracts

ENV PATH="/root/.avm/bin:${PATH}"
#   ENV PATH="/root/.local/share/solana/install/active_release/bin:$PATH"

# Configure Solana for development
#   RUN solana config set --url localhost \
#       && solana-keygen new --no-bip39-passphrase --silent

# Expose common ports
EXPOSE 8899 8900 9900

RUN mkdir -p /solana
#COPY /home/carly/.config/solana /solana
# RUN solana config set --keypair /solana/id.json
# RUN solana config set --url devnet
COPY . . 
WORKDIR /gamegains/contracts/gamegains-contracts
# Clear Solana cache and rebuild platform tools if needed
RUN rm -rf /root/.cache/solana/

# Build with retry mechanism for flaky platform tools
RUN anchor build || (rm -rf /root/.cache/solana/ && anchor build)

# Copy and make startup script executable
COPY startup.sh /gamegains/contracts/startup.sh
RUN chmod +x /gamegains/contracts/startup.sh

# Default command
CMD ["/gamegains/contracts/startup.sh"]
