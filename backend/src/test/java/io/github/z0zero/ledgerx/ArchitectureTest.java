package io.github.z0zero.ledgerx;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideOutsideOfPackages;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noCodeUnits;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noFields;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import jakarta.persistence.Entity;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.stream.Stream;
import org.springframework.data.repository.Repository;
import org.springframework.web.bind.annotation.RestController;

/** The module boundaries of the monolith. A violation fails the build, so the structure cannot erode silently. */
@AnalyzeClasses(packagesOf = LedgerXApplication.class, importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    private static final String ROOT = LedgerXApplication.class.getPackageName();
    private static final String[] MODULES_WITH_MONEY = {"..shared.money..", "..ledger..", "..wallet..", "..payment.."};

    private static final DescribedPredicate<JavaClass> FRACTIONAL_NUMBER = DescribedPredicate.describe(
            "a floating point or decimal number",
            type -> Stream.of(double.class, Double.class, float.class, Float.class, BigDecimal.class)
                    .anyMatch(type::isEquivalentTo));

    @ArchTest
    static final ArchRule sharedKnowsNoOtherModule = moduleDependsOnlyOn("shared");

    @ArchTest
    static final ArchRule workspaceDependencies = moduleDependsOnlyOn("workspace", "shared");

    @ArchTest
    static final ArchRule activityDependencies = moduleDependsOnlyOn("activity", "shared", "workspace");

    @ArchTest
    static final ArchRule identityDependencies = moduleDependsOnlyOn("identity", "shared", "workspace");

    @ArchTest
    static final ArchRule ledgerDependencies = moduleDependsOnlyOn("ledger", "shared", "workspace", "activity");

    @ArchTest
    static final ArchRule walletDependencies =
            moduleDependsOnlyOn("wallet", "shared", "workspace", "activity", "ledger");

    @ArchTest
    static final ArchRule paymentDependencies =
            moduleDependsOnlyOn("payment", "shared", "identity", "workspace", "ledger", "wallet");

    @ArchTest
    static final ArchRule systemDependencies = moduleDependsOnlyOn("system", "shared");

    /** It may use everything that it demonstrates. Nothing may depend on it, because it does not exist in other environments. */
    @ArchTest
    static final ArchRule sandboxDependencies = moduleDependsOnlyOn(
            "sandbox", "shared", "workspace", "activity", "identity", "ledger", "wallet", "payment");

    /** A new module needs a rule like those above. */
    @ArchTest
    static final ArchRule everyClassBelongsToAModuleWithARule = classes()
            .that()
            .doNotBelongToAnyOf(LedgerXApplication.class)
            .should()
            .resideInAnyPackage(Stream.of(
                            "shared",
                            "workspace",
                            "activity",
                            "identity",
                            "ledger",
                            "wallet",
                            "payment",
                            "system",
                            "sandbox")
                    .map(ArchitectureTest::packagesOf)
                    .toArray(String[]::new));

    @ArchTest
    static final ArchRule modulesHaveNoCycles =
            slices().matching("io.github.z0zero.ledgerx.(*)..").should().beFreeOfCycles();

    @ArchTest
    static final ArchRule moneyIsNotStoredInFractionalNumbers = noFields()
            .that()
            .areDeclaredInClassesThat()
            .resideInAnyPackage(MODULES_WITH_MONEY)
            .should()
            .haveRawType(FRACTIONAL_NUMBER);

    @ArchTest
    static final ArchRule moneyIsNotPassedOnInFractionalNumbers = noCodeUnits()
            .that()
            .areDeclaredInClassesThat()
            .resideInAnyPackage(MODULES_WITH_MONEY)
            .should()
            .haveRawReturnType(FRACTIONAL_NUMBER)
            .orShould()
            .haveRawParameterTypes(DescribedPredicate.anyElementThat(FRACTIONAL_NUMBER));

    @ArchTest
    static final ArchRule controllersDoNotUseRepositories = noClasses()
            .that()
            .areAnnotatedWith(RestController.class)
            .should()
            .dependOnClassesThat()
            .areAssignableTo(Repository.class);

    @ArchTest
    static final ArchRule persistenceStaysInsideItsModule = classes()
            .that()
            .areAnnotatedWith(Entity.class)
            .or()
            .areAssignableTo(Repository.class)
            .should()
            .bePackagePrivate();

    private static ArchRule moduleDependsOnlyOn(String module, String... allowedModules) {
        String[] allowed = Stream.concat(Stream.of(module), Arrays.stream(allowedModules))
                .map(ArchitectureTest::packagesOf)
                .toArray(String[]::new);
        return noClasses()
                .that()
                .resideInAPackage(packagesOf(module))
                .should()
                .dependOnClassesThat(resideInAPackage(ROOT + "..").and(resideOutsideOfPackages(allowed)));
    }

    private static String packagesOf(String module) {
        return ROOT + "." + module + "..";
    }
}
