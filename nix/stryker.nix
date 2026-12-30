{
  lib,
  stdenvNoCC,
  nodejs_26,
  pnpm_12,
  iplConfigHook,
  makeWrapper,
  bend,
  src,
  mitmCache,
}:
let
  composition = "@systemfsoftware/stryker-package";
  fallow = builtins.fromJSON (builtins.readFile (src + "/.fallowrc.json"));
  strykerApp = builtins.head (builtins.filter (zone: zone.name == "app/stryker-js") fallow.boundaries.zones);
  strykerAppDirectory = builtins.head (builtins.split "/src/" (builtins.head strykerApp.patterns));
  cli = lib.importJSON (src + "/${strykerAppDirectory}/package.json");
in
stdenvNoCC.mkDerivation {
  pname = "stryker";
  inherit (cli) version;
  inherit src mitmCache;

  postPatch = ''
    cat >> pnpm-workspace.yaml <<'YAML'
    supportedArchitectures:
      os: [current]
      cpu: [current]
      libc: [glibc, musl]
    YAML
  '';
  prePnpmInstall = ''
    export NODE_EXTRA_CA_CERTS="$MITM_CACHE_CA"
  '';
  pnpm_config_manage_package_manager_versions = "false";

  nativeBuildInputs = [ nodejs_26 pnpm_12 iplConfigHook makeWrapper bend ];

  buildPhase = ''
    runHook preBuild
    pnpm --recursive --if-present --filter ${lib.escapeShellArg "${composition}..."} run build
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    pnpm --filter ${lib.escapeShellArg composition} deploy --prod --offline --store-dir="$(pnpm store path)" --config.node-linker=hoisted "$out/lib"
    makeWrapper ${lib.getExe nodejs_26} "$out/bin/stryker" \
      --add-flags "$out/lib/node_modules/@systemfsoftware/stryker-js/dist/main.mjs"
    runHook postInstall
  '';

  meta = {
    description = "StrykerJS for Effect: the stryker CLI with its vitest runner, TypeScript checker and Effect ignorers";
    homepage = "https://github.com/systemfsoftware/stryker-js-effect";
    license = lib.licenses.asl20;
    mainProgram = "stryker";
    platforms = [ "x86_64-linux" "aarch64-linux" ];
  };
}
