{
  description = "the formatter and runtimes the stryker-js-effect check chain shells out to";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    comment-checker = {
      url = "github:systemfsoftware/comment-checker";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # Hashless pnpm store: each lockfile integrity is the fetch hash.
    # fetchPnpmDeps needs a second store-wide hash that Dependabot cannot update.
    # A package built from this workspace takes this overlay to get
    # `importPnpmLock` and `iplConfigHook` into its `callPackage` arguments.
    importPnpmLock = {
      url = "github:Scrumplex/importPnpmLock.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # gritlint, built and gated by its own repository at the locked commit.
    # Its nixpkgs is not followed: gritlint's CI proved the build against its
    # own lock. Only the `gritlint` package and the dev shell reference it.
    gritlint.url = "github:systemfsoftware/gritlint";
    dprint.url = "github:systemfsoftware/dprint";
    # The proof kernel and compiler the workspace bend cores build with.
    bend.url = "github:systemfsoftware/bend/5838603c692e02cd8c368b988394e34bf328cb0e";
    tool-sandbox = {
      url = "github:systemfsoftware/tool-sandbox/d5defc77d1bf20678fb65f045ccf863dea2eab85";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # One `pnpm pack` tarball per workspace package, built offline from the
    # lockfile by the same builder systemfsoftware uses.
    pnpm-release-management = {
      url = "github:systemfsoftware/pnpm-release-management";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, comment-checker, importPnpmLock, gritlint, dprint, bend, tool-sandbox, pnpm-release-management }:
    let
      lib = nixpkgs.lib;
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn: nixpkgs.lib.genAttrs systems (system: fn nixpkgs.legacyPackages.${system});
      workspaceOf = pkgs:
        pnpm-release-management.lib.mkPnpmWorkspacePackages {
          inherit pkgs;
          src = self;
          pname = "stryker-js-effect";
          pnpm = pkgs.pnpm_12;
          nativeBuildInputs = [ bend.packages.${pkgs.stdenv.hostPlatform.system}.default ];
        };
    in
    {
      packages = forEachSystem (pkgs:
        let
          pkgs' = pkgs.extend importPnpmLock.overlays.default;
          unwrapped = comment-checker.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker-unwrapped;
          sandboxed = comment-checker.packages.${pkgs.stdenv.hostPlatform.system}.comment-checker;
          workspace = workspaceOf pkgs;
          own = {
            stryker = pkgs.callPackage ./nix/stryker.nix {
              inherit (importPnpmLock.legacyPackages.${pkgs.stdenv.hostPlatform.system}) iplConfigHook;
              inherit (workspace) mitmCache;
              bend = bend.packages.${pkgs.stdenv.hostPlatform.system}.default;
              src = self;
            };
            deno = pkgs.deno;
            fallow = pkgs.callPackage ./nix/fallow.nix {
              wrapSandboxed = tool-sandbox.lib.wrapSandboxed pkgs;
            };
            comment-checker = sandboxed;
            comment-checker-unwrapped = unwrapped;
            # The bwrap-sandboxed upstream `gritlint` needs unprivileged user
            # namespaces, which Ubuntu 24.04 runners refuse without a workflow
            # step this repo's read-only workflows cannot add.
            gritlint = gritlint.packages.${pkgs.stdenv.hostPlatform.system}.gritlint-unwrapped;
          };
          clashes = builtins.attrNames (builtins.intersectAttrs own workspace);
        in
        assert clashes == [ ] || throw "flake.nix: workspace packages ${lib.concatStringsSep ", " clashes} collide with flake packages";
        workspace // own);

      devShells = forEachSystem (pkgs:
        let
          system = pkgs.stdenv.hostPlatform.system;
        in
        {
          default = pkgs.mkShell {
            packages = [
              dprint.packages.${system}.default
              bend.packages.${system}.default
              self.packages.${system}.comment-checker
              self.packages.${system}.fallow
              self.packages.${system}.gritlint
              pkgs.nodejs_26
              pkgs.deno
              pkgs.pnpm_12
              # version-management and github-release-management, which the
              # reusable release workflow runs through `nix develop --command`
              pnpm-release-management.packages.${system}.release-tools
              # The changeset check (`devshell: true`) runs inside it
              pnpm-release-management.packages.${system}.sandbox
            ];
          };
        });
    };
}
