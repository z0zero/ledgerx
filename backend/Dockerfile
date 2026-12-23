# syntax=docker/dockerfile:1
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /workspace
COPY pom.xml ./
COPY src ./src
# Formatting and tests run in CI. The image build only needs the artifact.
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -DskipTests -Dspotless.check.skip package
RUN java -Djarmode=tools -jar target/ledgerx.jar extract --layers --destination target/layers

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S ledgerx && adduser -S -G ledgerx ledgerx
WORKDIR /app
# Dependencies change less often than the application, so they get their own layers.
COPY --from=build /workspace/target/layers/dependencies/ ./
COPY --from=build /workspace/target/layers/snapshot-dependencies/ ./
COPY --from=build /workspace/target/layers/spring-boot-loader/ ./
COPY --from=build /workspace/target/layers/application/ ./
USER ledgerx
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-jar", "ledgerx.jar"]
