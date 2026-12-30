{
  description = "stryker-js-effect dev shell: the formatter and runtimes the check chain shells out to";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    comment-checker = {
      url = "github:systemfsoftware/comment-checker";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    gritlint.url = "github:systemfsoftware/gritlint";
    dprint.url = "github:systemfsoftware/dprint";
    # The proof kernel and compiler the workspace bend cores build with.
    bend.url = "github:systemfsoftware/bend/5838603c692e02cd8c368b988394e34bf328cb0e";
    tool-sandbox = {
      url = "github:systemfsoftware/tool-sandbox/d5defc77d1bf20678fb65f045ccf863dea2eab85";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    pnpm-release-management = {
      url = "github:systemfsoftware/pnpm-release-management";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { nixpkgs, comment-checker, gritlint, dprint, bend, tool-sandbox, pnpm-release-management, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn: nixpkgs.lib.genAttrs systems (system: fn nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forEachSystem (pkgs:
        let
          system = pkgs.stdenv.hostPlatform.system;
          fallow = pkgs.callPackage ./fallow.nix {
            wrapSandboxed = tool-sandbox.lib.wrapSandboxed pkgs;
          };
        in
        {
          default = pkgs.mkShell {
            packages = [
              dprint.packages.${system}.default
              bend.packages.${system}.default
              comment-checker.packages.${system}.comment-checker
              gritlint.packages.${system}.gritlint-unwrapped
              fallow
              pkgs.nodejs_26
              pkgs.deno
              pkgs.pnpm_12
              pnpm-release-management.packages.${system}.release-tools
              pnpm-release-management.packages.${system}.sandbox
            ];
          };
        });
    };
}
